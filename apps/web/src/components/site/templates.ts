/**
 * 3D 空间模板（Issue #12）
 *
 * 模板是**产品内容**，不是示例数据：每个模板代表一类真实空间的粗略积木布局，
 * 让用户一进来就能看到「穿墙衰减」在多种材质/障碍物上的效果，再在此基础上改。
 *
 * 口径（与 packages/schema/src/site.ts 一致）：
 *  · 单位是米，地面 y=0，X/Z 是平面；坐标原点在空间左下角（西南角），全部落在 footprint 内；
 *  · 墙体是实心线段（Phase 1 不含门洞/窗洞），外围墙与隔断都按实际材质估算衰减；
 *  · 障碍物是轴对齐盒子，x/z 是中心；货架/机柜/方块只是规划级近似，不是设备模型；
 *  · 面积（areaM2）按 footprint 的地面面积登记，供模板选择器展示；不代表净使用面积。
 *
 * 模板只被 store 的 applySiteTemplate 与测试使用（纯数据，不依赖 React）。
 */
import {
  SITE_DEFAULT_WALL_HEIGHT_M,
  SITE_DEFAULT_WALL_THICKNESS_M,
  SITE_OBSTACLE_DEFAULTS,
  emptySite,
  type Site,
  type SiteMaterialId,
  type SiteObstacle,
  type SiteObstacleKind,
  type SiteWall,
} from '@toposmith/schema';

export type SiteTemplateKey = 'empty' | 'house' | 'office' | 'factory';

export interface SiteTemplateMeta {
  key: SiteTemplateKey;
  /** 模板显示名（带空间类型与布局名） */
  name: string;
  /** 一句话说明（含关键材质/障碍物） */
  description: string;
  /** footprint（米）：供选择器展示，也是测试检查所有积木都落在其内的边界 */
  widthM: number;
  depthM: number;
  /** 地面面积（m²）= widthM × depthM；empty 为 0 */
  areaM2: number;
  build: () => Site;
}

const WALL_H = SITE_DEFAULT_WALL_HEIGHT_M;
const WALL_T = SITE_DEFAULT_WALL_THICKNESS_M;

function wall(
  id: string,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  material: SiteMaterialId = 'drywall',
  heightM: number = WALL_H,
  thicknessM: number = WALL_T,
): SiteWall {
  return { id, a: { x: ax, z: az }, b: { x: bx, z: bz }, heightM, thicknessM, material };
}

function obstacle(
  id: string,
  kind: SiteObstacleKind,
  name: string,
  x: number,
  z: number,
  dims: Partial<{ widthM: number; depthM: number; heightM: number; material: SiteMaterialId }> = {},
): SiteObstacle {
  const defaults = SITE_OBSTACLE_DEFAULTS[kind];
  return {
    id,
    kind,
    name,
    x,
    z,
    widthM: dims.widthM ?? defaults.widthM,
    depthM: dims.depthM ?? defaults.depthM,
    heightM: dims.heightM ?? defaults.heightM,
    material: dims.material ?? defaults.material,
  };
}

/**
 * 住宅 · 两室一厅：9 m × 7 m = 63 m²
 *
 * 左侧客厅（x 0–4）、右上卧室 A（x 4–9, z 0–4）、右下卧室 B（x 4–9, z 4–7）。
 * 隔断为石膏板；沙发/餐桌/床为木质方块；弱电柜与置物架为金属。
 */
function buildHouse(): Site {
  return {
    version: 1,
    walls: [
      wall('site-wall-1', 0, 0, 9, 0),
      wall('site-wall-2', 9, 0, 9, 7),
      wall('site-wall-3', 9, 7, 0, 7),
      wall('site-wall-4', 0, 7, 0, 0),
      wall('site-wall-5', 4, 0, 4, 4),
      wall('site-wall-6', 4, 4, 9, 4),
    ],
    obstacles: [
      obstacle('site-obstacle-1', 'shelf', '客厅置物架', 2.2, 6.4, { heightM: 1.8 }),
      obstacle('site-obstacle-2', 'block', '沙发', 0.7, 4.2, {
        widthM: 0.9,
        depthM: 2.2,
        heightM: 0.85,
        material: 'wood',
      }),
      obstacle('site-obstacle-3', 'block', '餐桌', 2.2, 1.6, {
        widthM: 1.4,
        depthM: 0.9,
        heightM: 0.75,
        material: 'wood',
      }),
      obstacle('site-obstacle-4', 'rack', '家庭弱电柜', 3.2, 0.7),
      obstacle('site-obstacle-5', 'block', '床', 6.6, 2.4, {
        widthM: 1.8,
        depthM: 2.0,
        heightM: 0.5,
        material: 'wood',
      }),
    ],
  };
}

/**
 * 办公室 · 开放办公区：16 m × 10 m = 160 m²
 *
 * 右上会议室（x 10–16, z 0–4）、左下储物间（x 0–5, z 7–10）用石膏板隔断；
 * 开放区放两组文件货架与两台机柜，会议室放会议桌，另有一处储物箱。
 */
function buildOffice(): Site {
  return {
    version: 1,
    walls: [
      wall('site-wall-1', 0, 0, 16, 0),
      wall('site-wall-2', 16, 0, 16, 10),
      wall('site-wall-3', 16, 10, 0, 10),
      wall('site-wall-4', 0, 10, 0, 0),
      wall('site-wall-5', 10, 0, 10, 4),
      wall('site-wall-6', 10, 4, 16, 4),
      wall('site-wall-7', 0, 7, 5, 7),
      wall('site-wall-8', 5, 7, 5, 10),
    ],
    obstacles: [
      obstacle('site-obstacle-1', 'shelf', '文件货架 A', 1.8, 8.8),
      obstacle('site-obstacle-2', 'shelf', '文件货架 B', 3.8, 8.8),
      obstacle('site-obstacle-3', 'rack', '网络机柜', 15.3, 5.6),
      obstacle('site-obstacle-4', 'rack', '服务器机柜', 15.3, 6.8),
      obstacle('site-obstacle-5', 'block', '会议桌', 13.0, 2.2, {
        widthM: 3.0,
        depthM: 1.2,
        heightM: 0.75,
        material: 'wood',
      }),
      obstacle('site-obstacle-6', 'block', '储物箱', 2.5, 5.5, {
        widthM: 1.5,
        depthM: 1.2,
        heightM: 1.2,
        material: 'wood',
      }),
    ],
  };
}

/**
 * 车间 · 仓储区：24 m × 14 m = 336 m²
 *
 * 外围墙为 4 m 高混凝土（厚 0.25 m）；左上角控制室（x 0–8, z 0–5）与
 * 右下角备件库（x 16–24, z 9–14）用 2.8 m 石膏板隔断。
 * 中部为原料/成品货架，右侧两台金属加工机床与配电/网络机柜，左下托盘堆。
 */
function buildFactory(): Site {
  return {
    version: 1,
    walls: [
      wall('site-wall-1', 0, 0, 24, 0, 'concrete', 4.0, 0.25),
      wall('site-wall-2', 24, 0, 24, 14, 'concrete', 4.0, 0.25),
      wall('site-wall-3', 24, 14, 0, 14, 'concrete', 4.0, 0.25),
      wall('site-wall-4', 0, 14, 0, 0, 'concrete', 4.0, 0.25),
      wall('site-wall-5', 0, 5, 8, 5),
      wall('site-wall-6', 8, 5, 8, 0),
      wall('site-wall-7', 16, 9, 16, 14),
      wall('site-wall-8', 16, 9, 24, 9),
    ],
    obstacles: [
      obstacle('site-obstacle-1', 'shelf', '原料货架 A', 11.0, 3.0, {
        widthM: 3.0,
        depthM: 0.8,
        heightM: 2.4,
      }),
      obstacle('site-obstacle-2', 'shelf', '原料货架 B', 11.0, 5.2, {
        widthM: 3.0,
        depthM: 0.8,
        heightM: 2.4,
      }),
      obstacle('site-obstacle-3', 'shelf', '成品货架 A', 11.0, 8.0, {
        widthM: 3.0,
        depthM: 0.8,
        heightM: 2.4,
      }),
      obstacle('site-obstacle-4', 'shelf', '成品货架 B', 11.0, 10.2, {
        widthM: 3.0,
        depthM: 0.8,
        heightM: 2.4,
      }),
      obstacle('site-obstacle-5', 'rack', '配电与网络机柜', 22.5, 1.0),
      obstacle('site-obstacle-6', 'block', '加工机床 A', 20.0, 4.0, {
        widthM: 2.4,
        depthM: 1.6,
        heightM: 1.8,
      }),
      obstacle('site-obstacle-7', 'block', '加工机床 B', 20.0, 7.0, {
        widthM: 2.4,
        depthM: 1.6,
        heightM: 1.8,
      }),
      obstacle('site-obstacle-8', 'block', '托盘堆', 4.0, 10.5, {
        widthM: 1.5,
        depthM: 1.5,
        heightM: 1.2,
        material: 'wood',
      }),
      obstacle('site-obstacle-9', 'shelf', '备件货架', 20.0, 12.0, {
        widthM: 3.0,
        depthM: 0.8,
        heightM: 2.4,
      }),
    ],
  };
}

export const SITE_TEMPLATES: readonly SiteTemplateMeta[] = [
  {
    key: 'empty',
    name: '空白',
    description: '空白空间：从零开始画墙、放置货架与机柜。',
    widthM: 0,
    depthM: 0,
    areaM2: 0,
    build: emptySite,
  },
  {
    key: 'house',
    name: '住宅 · 两室一厅',
    description: '石膏板隔断分出两间卧室，木质家具与金属置物架 / 弱电柜。',
    widthM: 9,
    depthM: 7,
    areaM2: 63,
    build: buildHouse,
  },
  {
    key: 'office',
    name: '办公室 · 开放办公区',
    description: '会议室与储物间隔断，文件货架、网络 / 服务器机柜与会议桌。',
    widthM: 16,
    depthM: 10,
    areaM2: 160,
    build: buildOffice,
  },
  {
    key: 'factory',
    name: '车间 · 仓储区',
    description: '4 m 混凝土外墙，控制室与备件库隔断，四排货架与两台金属机床。',
    widthM: 24,
    depthM: 14,
    areaM2: 336,
    build: buildFactory,
  },
] as const;

export const DEFAULT_SITE_TEMPLATE_KEY: SiteTemplateKey = 'empty';

export function siteTemplateByKey(key: SiteTemplateKey): SiteTemplateMeta {
  return SITE_TEMPLATES.find((template) => template.key === key) ?? SITE_TEMPLATES[0]!;
}

/** 生成一份可独立修改的模板空间（每次调用都新建对象，避免模板之间共享引用）。 */
export function buildSiteTemplate(key: SiteTemplateKey): Site {
  return siteTemplateByKey(key).build();
}
