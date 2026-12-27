/**
 * 3D 空间画布的纯几何助手（不依赖 three / DOM，可单测）。
 *
 * 口径（Issue #12 / D-81）：
 *  · Site 单位是米；地面 y=0，X/Z 为平面；
 *  · 2D 世界坐标 → 米：x / WORLD_UNITS_PER_METER，z = y / WORLD_UNITS_PER_METER；
 *  · 设备高度取 schema 的 deviceElevationM(kind)；
 *  · 平面绘制吸附到 SITE_WALL_GRID_M（0.5m）；
 *  · 障碍物拖拽矩形以中心 + 宽深表达，小于最小边长视为无效。
 */

import {
  SITE_OBSTACLE_DEFAULTS,
  SITE_WALL_GRID_M,
  WORLD_UNITS_PER_METER,
  deviceElevationM,
  type Device,
  type Site,
  type SiteObstacle,
  type SitePoint,
} from '@toposmith/schema';

/** 障碍物拖拽的最小边长（米） */
export const SITE_MIN_OBSTACLE_M = 0.4;
/** 墙段最短长度（米）：网格吸附后非零即 0.5m，避免零长度墙 */
export const SITE_MIN_WALL_M = SITE_WALL_GRID_M;

/** 没有任何内容时的默认取景范围（米） */
export const SITE_DEFAULT_BOUNDS = { minX: -5, maxX: 5, minZ: -5, maxZ: 5 } as const;

export interface SiteVec3 {
  x: number;
  y: number;
  z: number;
}

/** 平面上的矩形（米）：x/z 是中心，widthM 沿 X、depthM 沿 Z */
export interface SiteRect {
  x: number;
  z: number;
  widthM: number;
  depthM: number;
}

export interface SiteBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
  /** 场景内最高物体高度（米），用于 3D 取景 */
  maxHeight: number;
  /** 是否有任何墙 / 障碍物 / 设备（空场景返回默认范围） */
  hasContent: boolean;
}

/** 2D 世界坐标（世界单位）→ Site 平面坐标（米） */
export function worldToSitePoint(worldX: number, worldY: number): SitePoint {
  return {
    x: worldX / WORLD_UNITS_PER_METER,
    z: worldY / WORLD_UNITS_PER_METER,
  };
}

/** 把单个坐标吸附到网格；非有限值按 0 处理，避免出现 -0 */
export function snapToGrid(value: number, step: number = SITE_WALL_GRID_M): number {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return 0;
  const snapped = Math.round(value / step) * step;
  // 消除 0.5 网格下可能出现的 -0 / 浮点尾差
  const cleaned = Number(snapped.toFixed(6));
  return Object.is(cleaned, -0) ? 0 : cleaned;
}

/** 平面点吸附到网格（默认 0.5m） */
export function snapSitePoint(point: SitePoint, step: number = SITE_WALL_GRID_M): SitePoint {
  return {
    x: snapToGrid(point.x, step),
    z: snapToGrid(point.z, step),
  };
}

/** 墙段长度（米） */
export function wallLength(a: SitePoint, b: SitePoint): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/** 是否值得生成一面墙（至少 0.5m） */
export function isDrawableWall(a: SitePoint, b: SitePoint): boolean {
  return wallLength(a, b) >= SITE_MIN_WALL_M - 1e-9;
}

/**
 * 从拖拽起止点得到障碍物矩形（中心 + 宽深）。
 * 任一边小于 minSize 返回 null（不落库）。
 */
export function rectFromDrag(
  a: SitePoint,
  b: SitePoint,
  minSize: number = SITE_MIN_OBSTACLE_M,
): SiteRect | null {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minZ = Math.min(a.z, b.z);
  const maxZ = Math.max(a.z, b.z);
  const widthM = maxX - minX;
  const depthM = maxZ - minZ;
  if (!Number.isFinite(widthM) || !Number.isFinite(depthM)) return null;
  if (widthM < minSize - 1e-9 || depthM < minSize - 1e-9) return null;
  return {
    x: Number(((minX + maxX) / 2).toFixed(6)),
    z: Number(((minZ + maxZ) / 2).toFixed(6)),
    widthM: Number(widthM.toFixed(6)),
    depthM: Number(depthM.toFixed(6)),
  };
}

/**
 * 墙段 → 盒体变换。
 * BoxGeometry 的长边沿本地 X；绕 Y 旋转 yaw 后本地 +X 指向 a→b。
 * 返回中心位置（y = heightM/2）、yaw 与长度。
 */
export function wallBoxTransform(
  a: SitePoint,
  b: SitePoint,
  heightM: number,
  thicknessM: number,
): { position: SiteVec3; yaw: number; lengthM: number; heightM: number; thicknessM: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  return {
    position: {
      x: (a.x + b.x) / 2,
      y: heightM / 2,
      z: (a.z + b.z) / 2,
    },
    // 本地 +X 经 rotateY(yaw) 后为 (cos yaw, 0, -sin yaw)；要等于 (dx, dz)/len → yaw = -atan2(dz, dx)
    // 零长度墙段直接给 0，避免 -0（调用方会跳过零长度墙）
    yaw: dx === 0 && dz === 0 ? 0 : -Math.atan2(dz, dx),
    lengthM: Math.hypot(dx, dz),
    heightM,
    thicknessM,
  };
}

/**
 * 设备在 3D 场景中的位置（米）：优先用 site.devicePlacements 的真实落位；
 * 没有覆盖时回落到 2D 位置投影 + 按 kind 的约定高度。
 */
export function deviceSitePosition(
  device: Pick<Device, 'id' | 'x' | 'y' | 'kind'>,
  site?: Site,
): SiteVec3 {
  const placement = site?.devicePlacements?.[device.id];
  if (placement) {
    return {
      x: placement.x,
      y: placement.elevationM ?? deviceElevationM(device.kind),
      z: placement.z,
    };
  }
  const point = worldToSitePoint(device.x, device.y);
  return { x: point.x, y: deviceElevationM(device.kind), z: point.z };
}

/** 障碍物尺寸兜底：数据缺省 / 非正数时退回该 kind 的默认尺寸 */
export function obstacleDimensions(
  obstacle: Pick<SiteObstacle, 'kind' | 'widthM' | 'depthM' | 'heightM'>,
): { widthM: number; depthM: number; heightM: number } {
  const fallback = SITE_OBSTACLE_DEFAULTS[obstacle.kind] ?? SITE_OBSTACLE_DEFAULTS.block;
  const positive = (value: number, alt: number): number =>
    Number.isFinite(value) && value > 0 ? value : alt;
  return {
    widthM: positive(obstacle.widthM, fallback.widthM),
    depthM: positive(obstacle.depthM, fallback.depthM),
    heightM: positive(obstacle.heightM, fallback.heightM),
  };
}

function boundsOf(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  maxHeight: number,
): SiteBounds {
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    depth: maxZ - minZ,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    maxHeight,
    hasContent: true,
  };
}

/**
 * 计算场景内容的平面范围（米）：墙体端点 ± 厚度、障碍物 ± 尺寸、设备投影 ± 0.3m。
 * 完全为空时返回默认 10m × 10m 范围，保证相机仍有合理取景。
 */
export function computeSiteBounds(
  site: Site,
  devices: Iterable<Pick<Device, 'id' | 'x' | 'y' | 'kind'>>,
): SiteBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxHeight = 0;

  for (const wall of site.walls) {
    const half = (Number.isFinite(wall.thicknessM) && wall.thicknessM > 0 ? wall.thicknessM : 0.2) / 2;
    for (const point of [wall.a, wall.b]) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) continue;
      minX = Math.min(minX, point.x - half);
      maxX = Math.max(maxX, point.x + half);
      minZ = Math.min(minZ, point.z - half);
      maxZ = Math.max(maxZ, point.z + half);
    }
    if (Number.isFinite(wall.heightM) && wall.heightM > 0) {
      maxHeight = Math.max(maxHeight, wall.heightM);
    }
  }

  for (const obstacle of site.obstacles) {
    if (!Number.isFinite(obstacle.x) || !Number.isFinite(obstacle.z)) continue;
    const dims = obstacleDimensions(obstacle);
    minX = Math.min(minX, obstacle.x - dims.widthM / 2);
    maxX = Math.max(maxX, obstacle.x + dims.widthM / 2);
    minZ = Math.min(minZ, obstacle.z - dims.depthM / 2);
    maxZ = Math.max(maxZ, obstacle.z + dims.depthM / 2);
    maxHeight = Math.max(maxHeight, dims.heightM);
  }

  const deviceRadius = 0.3;
  for (const device of devices) {
    const pos = deviceSitePosition(device, site);
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) continue;
    minX = Math.min(minX, pos.x - deviceRadius);
    maxX = Math.max(maxX, pos.x + deviceRadius);
    minZ = Math.min(minZ, pos.z - deviceRadius);
    maxZ = Math.max(maxZ, pos.z + deviceRadius);
    maxHeight = Math.max(maxHeight, pos.y + deviceRadius);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minZ) || !Number.isFinite(maxZ)) {
    return { ...SITE_DEFAULT_BOUNDS, width: 10, depth: 10, centerX: 0, centerZ: 0, maxHeight: 3, hasContent: false };
  }
  return boundsOf(minX, maxX, minZ, maxZ, Math.max(maxHeight, 1));
}
