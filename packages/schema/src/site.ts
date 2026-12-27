/**
 * 3D 空间模型（Site）：与逻辑拓扑同存一个 Scenario 的可选空间层。
 *
 * 设计口径（Issue #12 / D-81）：
 *  · **单位是米**：地面 y=0，X/Z 是平面；与 2D 世界坐标的换算仍用 `WORLD_UNITS_PER_METER = 20`；
 *  · **积木而非网格**：墙体是带高度/厚度/材质的线段；障碍物是轴对齐盒子（货架 / 机柜 / 方块）；
 *  · 只描述「哪面墙、哪个障碍物」，不描述自由曲面/材质纹理/楼层（多楼层在 Phase 2）；
 *  · 参数是**规划级估算**：材质衰减表是工程近似，不是电磁仿真；界面与文档必须披露。
 */

/** 空间模型结构版本；只增不破坏，旧场景没有 site 仍合法。 */
export const SITE_VERSION = 1 as const;

/** 物理材质（墙 / 障碍物共用一套参考衰减）。 */
export type SiteMaterialId = 'drywall' | 'brick' | 'concrete' | 'glass' | 'metal' | 'wood';

/** 参考频段：与 WifiBand 同名，避免本模块反向依赖 index。 */
export type SiteBand = '2.4G' | '5G' | '6G';

export interface SiteMaterialMeta {
  id: SiteMaterialId;
  label: string;
  /** 每穿过一次该材质（一面墙 / 一个障碍盒体）的参考衰减，dB（规划级近似） */
  attenuationDb: Record<SiteBand, number>;
  /** 给 3D 材质一个稳定的视觉色（不属于皮肤语义色，不参与推演） */
  color: string;
}

export const SITE_MATERIALS: Record<SiteMaterialId, SiteMaterialMeta> = {
  drywall: { id: 'drywall', label: '石膏板', attenuationDb: { '2.4G': 4, '5G': 6, '6G': 7 }, color: '#c9c2b2' },
  brick: { id: 'brick', label: '砖墙', attenuationDb: { '2.4G': 8, '5G': 10, '6G': 12 }, color: '#b4765a' },
  concrete: { id: 'concrete', label: '混凝土', attenuationDb: { '2.4G': 12, '5G': 15, '6G': 18 }, color: '#9a9a96' },
  glass: { id: 'glass', label: '玻璃', attenuationDb: { '2.4G': 2, '5G': 3, '6G': 4 }, color: '#9cc4d6' },
  metal: { id: 'metal', label: '金属', attenuationDb: { '2.4G': 15, '5G': 20, '6G': 24 }, color: '#7f8794' },
  wood: { id: 'wood', label: '木板', attenuationDb: { '2.4G': 3, '5G': 4, '6G': 5 }, color: '#b08a5c' },
};

export const SITE_MATERIAL_IDS = Object.keys(SITE_MATERIALS) as SiteMaterialId[];

export function siteMaterialAttenuationDb(material: SiteMaterialId, band: SiteBand): number {
  return SITE_MATERIALS[material].attenuationDb[band];
}

/** 平面上的点（米，X/Z；地面 y=0）。命名与 2D 的 Point 区分，避免 x/y 混淆。 */
export interface SitePoint {
  x: number;
  z: number;
}

/** 墙体：竖直的平面矩形，由平面线段 + 高度/厚度/材质描述。 */
export interface SiteWall {
  id: string;
  a: SitePoint;
  b: SitePoint;
  heightM: number;
  thicknessM: number;
  material: SiteMaterialId;
}

export type SiteObstacleKind = 'shelf' | 'rack' | 'block';

export const SITE_OBSTACLE_KIND_LABEL: Record<SiteObstacleKind, string> = {
  shelf: '货架',
  rack: '机柜',
  block: '方块',
};

/** 障碍物：轴对齐盒子，x/z 是盒体中心，widthM/depthM 是平面尺寸。 */
export interface SiteObstacle {
  id: string;
  kind: SiteObstacleKind;
  name?: string;
  x: number;
  z: number;
  widthM: number;
  depthM: number;
  heightM: number;
  material: SiteMaterialId;
}

/**
 * 3D 设备落位覆盖（可选）：内置 3D 场景或用户自定义空间可以把设备放在真实比例的房间里，
 * 而不受 2D 布局（示意图）的影响；缺省回落到 2D 世界中心 / 20 投影。
 * 坐标为米；elevationM 缺省取设备类型的默认高度（deviceElevationM）。
 */
export interface SiteDevicePlacement {
  x: number;
  z: number;
  elevationM?: number;
}

/** 3D 空间层：单楼层（多楼层 Phase 2 再扩）。 */
export interface Site {
  version: typeof SITE_VERSION;
  walls: SiteWall[];
  obstacles: SiteObstacle[];
  /** deviceId → 3D 落位；未知 / 已删除设备的 key 会被忽略（不阻断旧存档读取） */
  devicePlacements?: Record<string, SiteDevicePlacement>;
}

export function emptySite(): Site {
  return { version: SITE_VERSION, walls: [], obstacles: [] };
}

/** 默认尺寸（米）：模板与画墙/放货架工具共用，避免 UI 与测试各写一套数。 */
export const SITE_DEFAULT_WALL_HEIGHT_M = 2.8;
export const SITE_DEFAULT_WALL_THICKNESS_M = 0.2;
export const SITE_WALL_GRID_M = 0.5;
export const SITE_OBSTACLE_DEFAULTS: Record<SiteObstacleKind, { widthM: number; depthM: number; heightM: number; material: SiteMaterialId }> = {
  shelf: { widthM: 2.0, depthM: 0.6, heightM: 2.0, material: 'metal' },
  rack: { widthM: 0.8, depthM: 0.8, heightM: 2.0, material: 'metal' },
  block: { widthM: 1.5, depthM: 1.5, heightM: 1.2, material: 'concrete' },
};

/**
 * 设备在 3D 里的默认高度（米）。这是展示与穿墙估算的**共同默认**：
 * AP 装天花板附近、基站更高、终端在桌面/手持高度；不是用户字段（Phase 1 不做设备高度编辑）。
 * 上架设备仍在 2D 坐标投影位置，高度按 1.1m 近似。
 */
const DEVICE_ELEVATION_M: Record<string, number> = {
  ap: 2.6,
  'base-station': 3.0,
  cloud: 1.5,
  rack: 1.0,
  router: 1.2,
  switch: 1.2,
  olt: 1.2,
  ont: 1.2,
};

export function deviceElevationM(kind: string): number {
  return DEVICE_ELEVATION_M[kind] ?? 1.1;
}
