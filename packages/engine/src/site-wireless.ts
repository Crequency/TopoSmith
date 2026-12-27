/**
 * 3D 空间无线衰减（`measureSiteWireless`）
 *
 * 在 2D 逻辑拓扑之上叠加可选的 `Site` 空间层（Issue #12 / D-81）：
 * 把每条无线线缆当作一条从提供方（AP / 基站）到客户端的 3D 射线，
 * 算出自由空间损耗、穿过墙体/障碍物的经验衰减，以及估算 RSSI 与质量档位。
 *
 * 纪律：
 *  1. **纯函数**：只读 `World` 与 `Site`，不碰时钟/随机数，结果按线缆 id 稳定排序；
 *  2. **不改关联判定**：本函数只做估算，不参与、也不改变引擎现有的无线关联/覆盖判定；
 *  3. **简化写在明处**：规划级估算，材质表是工程近似；口径与限制全部列在 `SITE_WIRELESS_NOTES`。
 */

import {
  SITE_MATERIALS,
  SITE_OBSTACLE_KIND_LABEL,
  WORLD_UNITS_PER_METER,
  deviceCenter,
  deviceElevationM,
  isCellularStandard,
  siteMaterialAttenuationDb,
  type Device,
  type Site,
  type SiteBand,
  type SiteMaterialId,
  type SiteObstacle,
  type SiteWall,
} from '@toposmith/schema';
import { RADIO_TX_DBM, radioChannelFrequencyMhz } from '@toposmith/catalog';
import type { World } from './model';
import { freeSpaceLossDb, type SignalQuality } from './wireless';

/** 一次穿墙 / 穿障碍物的记录（点在 3D 空间，米） */
export interface SitePenetration {
  kind: 'wall' | 'obstacle';
  /** 墙体或障碍物的 id */
  id: string;
  /** 展示用名称：墙体带材质，障碍物优先用 name，否则用类型名 */
  label: string;
  material: SiteMaterialId;
  /** 本次穿透带来的衰减（dB，按当前频段的材质表） */
  attenuationDb: number;
  /** 射线与墙体/障碍物的交点（米，y 向上、地面 0） */
  point: { x: number; y: number; z: number };
}

/** 一条无线链路在 3D 空间里的估算结果 */
export interface SiteWirelessPath {
  cableId: string;
  /** 提供方（AP / 基站）设备 id 与名称 */
  apId: string;
  apName: string;
  /** 客户端设备 id 与名称 */
  clientId: string;
  clientName: string;
  /** 材质衰减采用的参考频段（蜂窝映射到 5G，见 notes） */
  band: SiteBand;
  /** 自由空间损耗使用的频点（MHz，来自目录） */
  frequencyMhz: number;
  /** AP 到客户端的 3D 直线距离（米，保留 1 位小数） */
  distanceM: number;
  /** 自由空间路径损耗（dB） */
  freeSpaceLossDb: number;
  /** 所有穿透衰减之和（dB） */
  obstructionLossDb: number;
  /** 估算接收电平（dBm，取整） */
  estimatedRssiDbm: number;
  quality: SignalQuality;
  /** 按射线从 AP 到客户端方向排序的穿透列表 */
  penetrations: SitePenetration[];
}

/** 3D 空间里的一个点（米；x/z 为平面，y 向上、地面 0） */
interface Point3 {
  x: number;
  y: number;
  z: number;
}

interface RawHit {
  /** 射线参数（0 = AP，1 = 客户端） */
  t: number;
  kind: 'wall' | 'obstacle';
  id: string;
  label: string;
  material: SiteMaterialId;
  point: Point3;
}

/** 浮点比较用的极小量 */
const EPS = 1e-9;
/** 共享端点/共面交叉去重阈值（米 / 参数） */
const DEDUPE_EPS = 1e-6;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 设备在 3D 空间的位置（米）：优先用 site.devicePlacements 的真实落位；
 * 没有覆盖时回落到 2D 卡片中心按 20 世界单位 = 1 m 投影；高度取覆盖值或类型默认值。
 */
function devicePoint(device: Device, site: Site | undefined): Point3 {
  const placement = site?.devicePlacements?.[device.id];
  if (placement) {
    return {
      x: placement.x,
      y: placement.elevationM ?? deviceElevationM(device.kind),
      z: placement.z,
    };
  }
  const center = deviceCenter(device);
  return {
    x: center.x / WORLD_UNITS_PER_METER,
    y: deviceElevationM(device.kind),
    z: center.y / WORLD_UNITS_PER_METER,
  };
}

/** 提供方 = 无线口配置为 AP 的一端（AP / 基站都是 mode: 'ap'） */
function isProvider(device: Device): boolean {
  return device.wireless?.mode === 'ap';
}

/**
 * 材质衰减采用的参考频段：WiFi 取提供方配置的频段（缺省 5G，与目录频点回退口径一致）；
 * 蜂窝（LTE / NR）没有 WiFi 频段，按 5G 参考频段取值（notes 已披露）。
 */
function siteBandOf(provider: Device): SiteBand {
  const radio = provider.wireless;
  if (isCellularStandard(radio?.standard)) return '5G';
  return radio?.band ?? '5G';
}

/** 质量档位：按估算 RSSI 的四档阈值（与 UI 共用同一口径） */
function qualityOfRssi(rssiDbm: number): SignalQuality {
  if (rssiDbm >= -55) return 'excellent';
  if (rssiDbm >= -65) return 'good';
  if (rssiDbm >= -75) return 'fair';
  return 'weak';
}

/** 射线与竖直墙体的交点（XZ 平面线段求交 + 高度检查；厚度不参与计算） */
function wallHit(wall: SiteWall, a: Point3, b: Point3): RawHit | null {
  const rx = b.x - a.x;
  const rz = b.z - a.z;
  const sx = wall.b.x - wall.a.x;
  const sz = wall.b.z - wall.a.z;
  const denom = rx * sz - rz * sx;
  if (Math.abs(denom) < EPS) return null; // 平行或共线：不算穿过

  const qx = wall.a.x - a.x;
  const qz = wall.a.z - a.z;
  const t = (qx * sz - qz * sx) / denom;
  const u = (qx * rz - qz * rx) / denom;

  // 交点必须在射线内部，且落在墙段上（含端点，共享端点稍后统一去重）
  if (!(t > EPS && t < 1 - EPS)) return null;
  if (u < -EPS || u > 1 + EPS) return null;

  const y = a.y + t * (b.y - a.y);
  if (y < -EPS || y > wall.heightM + EPS) return null; // 从墙顶上方飞过 = 不穿墙

  return {
    t,
    kind: 'wall',
    id: wall.id,
    label: `墙体（${SITE_MATERIALS[wall.material].label}）`,
    material: wall.material,
    point: {
      x: round2(a.x + t * rx),
      y: round2(Math.max(0, y)),
      z: round2(a.z + t * rz),
    },
  };
}

/** 射线与障碍物轴对齐盒子（中心 x/z、宽/深、地面 0 到 heightM）求交；每个盒子只计一次 */
function obstacleHit(obstacle: SiteObstacle, a: Point3, b: Point3): RawHit | null {
  const min = [obstacle.x - obstacle.widthM / 2, 0, obstacle.z - obstacle.depthM / 2] as const;
  const max = [obstacle.x + obstacle.widthM / 2, obstacle.heightM, obstacle.z + obstacle.depthM / 2] as const;
  const origin = [a.x, a.y, a.z] as const;
  const dir = [b.x - a.x, b.y - a.y, b.z - a.z] as const;

  let tMin = 0;
  let tMax = 1;
  for (let axis = 0; axis < 3; axis += 1) {
    const d = dir[axis];
    const o = origin[axis];
    if (Math.abs(d) < EPS) {
      if (o < min[axis] - EPS || o > max[axis] + EPS) return null;
      continue;
    }
    let t1 = (min[axis] - o) / d;
    let t2 = (max[axis] - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  // 只擦过盒子的边/角（区间长度为 0）不算穿过，也避免在共享边上重复计数
  if (tMax - tMin <= EPS) return null;
  const enter = tMin;

  return {
    t: enter,
    kind: 'obstacle',
    id: obstacle.id,
    label: obstacle.name?.trim() || SITE_OBSTACLE_KIND_LABEL[obstacle.kind],
    material: obstacle.material,
    point: {
      x: round2(a.x + enter * dir[0]),
      y: round2(Math.max(0, a.y + enter * dir[1])),
      z: round2(a.z + enter * dir[2]),
    },
  };
}

/** 收集并排序所有穿透；同一位置（共享端点/共面）只保留一次，保证确定性 */
function collectPenetrations(
  site: Site | undefined,
  a: Point3,
  b: Point3,
  band: SiteBand,
): { penetrations: SitePenetration[]; obstructionLossDb: number } {
  const walls = site?.walls ?? [];
  const obstacles = site?.obstacles ?? [];
  const raw: RawHit[] = [];

  for (const wall of walls) {
    const hit = wallHit(wall, a, b);
    if (hit) raw.push(hit);
  }
  for (const obstacle of obstacles) {
    const hit = obstacleHit(obstacle, a, b);
    if (hit) raw.push(hit);
  }

  raw.sort(
    (x, y) =>
      x.t - y.t ||
      (x.kind === y.kind ? 0 : x.kind === 'wall' ? -1 : 1) ||
      x.id.localeCompare(y.id),
  );

  const kept: RawHit[] = [];
  for (const hit of raw) {
    const last = kept[kept.length - 1];
    if (
      last &&
      Math.abs(hit.t - last.t) <= DEDUPE_EPS &&
      Math.abs(hit.point.x - last.point.x) <= DEDUPE_EPS &&
      Math.abs(hit.point.y - last.point.y) <= DEDUPE_EPS &&
      Math.abs(hit.point.z - last.point.z) <= DEDUPE_EPS
    ) {
      continue;
    }
    kept.push(hit);
  }

  const penetrations: SitePenetration[] = kept.map((hit) => ({
    kind: hit.kind,
    id: hit.id,
    label: hit.label,
    material: hit.material,
    attenuationDb: siteMaterialAttenuationDb(hit.material, band),
    point: hit.point,
  }));
  const obstructionLossDb = penetrations.reduce((sum, item) => sum + item.attenuationDb, 0);
  return { penetrations, obstructionLossDb };
}

/**
 * 计算场景中所有无线线缆在 3D 空间里的衰减与估算 RSSI。
 *
 * @param world 推演世界（只读）
 * @param site 3D 空间层；缺省时回退到 `world.scenario.site`，都没有则只算自由空间
 * @returns 按 cableId 字典序排序的路径；没有提供方端点的无线线缆会被跳过
 */
export function measureSiteWireless(world: World, site?: Site): SiteWirelessPath[] {
  const resolved = site ?? world.scenario.site;
  const cables = [...world.scenario.cables]
    .filter((cable) => cable.type === 'wireless')
    .sort((a, b) => a.id.localeCompare(b.id));

  const paths: SiteWirelessPath[] = [];

  for (const cable of cables) {
    const devA = world.devices.get(cable.a.deviceId);
    const devB = world.devices.get(cable.b.deviceId);
    if (!devA || !devB) continue;

    // 提供方与客户端：沿用无线链路的口径（AP / 基站是提供方）；
    // 两端都是提供方（AP 中继）时按线缆 a → b 的固定顺序取 a 为提供方，保证确定性。
    let provider: Device;
    let client: Device;
    if (isProvider(devA)) {
      provider = devA;
      client = devB;
    } else if (isProvider(devB)) {
      provider = devB;
      client = devA;
    } else {
      continue; // 没有提供方（例如两端都是 STA）—— 跳过，不抛错
    }

    const apPoint = devicePoint(provider, site);
    const clientPoint = devicePoint(client, site);

    const band = siteBandOf(provider);
    const standard = provider.wireless?.standard ?? '802.11ax';
    const frequencyMhz = radioChannelFrequencyMhz(
      standard,
      provider.wireless?.band,
      provider.wireless?.channel,
    );
    const txDbm = RADIO_TX_DBM[standard] ?? 20;

    const distanceM = round1(
      Math.hypot(clientPoint.x - apPoint.x, clientPoint.y - apPoint.y, clientPoint.z - apPoint.z),
    );
    const freeSpaceLoss = round2(freeSpaceLossDb(distanceM, frequencyMhz));
    const { penetrations, obstructionLossDb } = collectPenetrations(
      resolved,
      apPoint,
      clientPoint,
      band,
    );
    const estimatedRssiDbm = Math.round(txDbm - freeSpaceLoss - obstructionLossDb);

    paths.push({
      cableId: cable.id,
      apId: provider.id,
      apName: provider.name,
      clientId: client.id,
      clientName: client.name,
      band,
      frequencyMhz,
      distanceM,
      freeSpaceLossDb: freeSpaceLoss,
      obstructionLossDb,
      estimatedRssiDbm,
      quality: qualityOfRssi(estimatedRssiDbm),
      penetrations,
    });
  }

  return paths;
}

/**
 * 模型假设与口径披露（UI 必须如实展示；纯文本，不做 markdown 渲染）。
 */
export const SITE_WIRELESS_NOTES: string[] = [
  '本结果是规划级估算，不是电磁仿真：只计算自由空间损耗与穿过墙体/障碍物的经验衰减，不含反射、折射、绕射、多径、人体/家具遮挡与天线方向图。',
  '自由空间损耗与 2D 无线测量同一公式：20·log10(max(1, d)) + 20·log10(f_MHz) − 27.55；d 为提供方到客户端的 3D 直线距离（含设备高度差），发射功率与频点取自目录典型值（RADIO_TX_DBM / 信道频点）。',
  '墙体按「平面线段 + 高度」的竖直平面计：射线每穿过一次就加一次该材质在当前频段的衰减，穿透点按设备高度在 3D 中求交；墙体厚度只用于 3D 显示，不参与计算。',
  '障碍物按轴对齐盒子（中心 x/z、宽/深、地面 0 到 heightM）计：射线每穿过一个盒子加一次材质衰减（进入/离开只计一次），穿透位置记为进入点。',
  '设备 3D 位置取 site.devicePlacements 的空间落位（打开 3D 空间时从当前 2D 布局一次性物化；内置 3D 预置已有真实落位），与 2D 布局独立：2D 拖动不改落位，3D 拖动不改 2D x/y；仅在旧数据 / 尚未物化时回退 2D 卡片中心 / 20 投影。高度取落位 elevationM 或类型约定值（AP 2.6 m、基站 3.0 m、其余 1.1 m，见 deviceElevationM）；墙体/障碍物均从地面起算，暂不支持多楼层与楼板。',
  '共享端点或共面交叉只计一次（按射线方向排序后去重），穿透列表按射线从提供方到客户端的先后顺序排列；同一输入的结果完全确定。',
  '材质衰减频段取提供方无线口配置的频段（缺省 5G）；蜂窝制式（LTE / NR）没有 WiFi 频段，材质衰减按 5G 参考频段取值，自由空间损耗仍按目录代表频点（LTE 1.8 GHz / NR 3.5 GHz）计算。',
  '估算 RSSI = 发射功率 − 自由空间损耗 − 穿透总衰减；质量档位：excellent ≥ −55 dBm、good ≥ −65 dBm、fair ≥ −75 dBm，其余为 weak。',
  '本函数只读取场景，不改变引擎现有的无线关联判定（SSID / 覆盖 / 制式校验与链路通断完全不受穿墙衰减影响）；没有提供方端点的无线线缆会被跳过。',
  '未传入 site 时使用 world.scenario.site；两者都不存在或为空时，仍然返回只含自由空间损耗的路径。',
];
