/**
 * 3D 空间画布纯几何助手单测（不依赖 three / DOM）。
 *
 * 覆盖：世界坐标→米、网格吸附、拖拽矩形、墙段盒体变换、设备投影/高度、
 * 障碍物尺寸兜底与场景取景范围。
 */

import { describe, expect, it } from 'vitest';
import {
  SITE_MATERIALS,
  SITE_OBSTACLE_DEFAULTS,
  SITE_VERSION,
  SITE_WALL_GRID_M,
  WORLD_UNITS_PER_METER,
  deviceElevationM,
  type Device,
  type Site,
  type SiteObstacle,
  type SiteWall,
} from '@toposmith/schema';
import {
  SITE_DEFAULT_BOUNDS,
  SITE_MIN_OBSTACLE_M,
  SITE_MIN_WALL_M,
  computeSiteBounds,
  deviceSitePosition,
  isDrawableWall,
  obstacleDimensions,
  rectFromDrag,
  snapSitePoint,
  snapToGrid,
  wallBoxTransform,
  wallLength,
  worldToSitePoint,
} from '../scene-geometry';

function wall(partial: Partial<SiteWall> & Pick<SiteWall, 'a' | 'b'>): SiteWall {
  return {
    id: 'w1',
    heightM: 2.8,
    thicknessM: 0.2,
    material: 'drywall',
    ...partial,
  };
}

function obstacle(partial: Partial<SiteObstacle> & Pick<SiteObstacle, 'x' | 'z'>): SiteObstacle {
  return {
    id: 'o1',
    kind: 'shelf',
    widthM: SITE_OBSTACLE_DEFAULTS.shelf.widthM,
    depthM: SITE_OBSTACLE_DEFAULTS.shelf.depthM,
    heightM: SITE_OBSTACLE_DEFAULTS.shelf.heightM,
    material: SITE_OBSTACLE_DEFAULTS.shelf.material,
    ...partial,
  };
}

function site(walls: SiteWall[], obstacles: SiteObstacle[] = []): Site {
  return { version: SITE_VERSION, walls, obstacles };
}

function device(
  partial: Partial<Device> & Pick<Device, 'x' | 'y' | 'kind'>,
): Pick<Device, 'id' | 'x' | 'y' | 'kind'> {
  return { id: partial.id ?? 'dev-test', x: partial.x, y: partial.y, kind: partial.kind };
}

describe('worldToSitePoint：2D 世界坐标 → 米', () => {
  it('按 20 世界单位 = 1m 换算，x→x、y→z', () => {
    expect(worldToSitePoint(0, 0)).toEqual({ x: 0, z: 0 });
    expect(worldToSitePoint(200, 100)).toEqual({ x: 10, z: 5 });
    expect(worldToSitePoint(-60, 40)).toEqual({ x: -3, z: 2 });
  });

  it('与 schema 的 WORLD_UNITS_PER_METER 口径一致', () => {
    const units = WORLD_UNITS_PER_METER * 7.5;
    expect(worldToSitePoint(units, units).x).toBeCloseTo(7.5, 10);
    expect(worldToSitePoint(0, units).z).toBeCloseTo(7.5, 10);
  });

  it('小数世界坐标不被取整', () => {
    expect(worldToSitePoint(10, 15)).toEqual({ x: 0.5, z: 0.75 });
  });
});

describe('snapToGrid / snapSitePoint：0.5m 网格吸附', () => {
  it('默认步长是 SITE_WALL_GRID_M = 0.5', () => {
    expect(SITE_WALL_GRID_M).toBe(0.5);
    expect(snapToGrid(0.24)).toBe(0);
    expect(snapToGrid(0.26)).toBe(0.5);
    expect(snapToGrid(1.24)).toBe(1);
    expect(snapToGrid(1.26)).toBe(1.5);
    expect(snapToGrid(1.75)).toBe(2);
  });

  it('负值四舍五入到最近的网格点（不偏向 0）', () => {
    expect(snapToGrid(-0.24)).toBe(0);
    expect(snapToGrid(-0.26)).toBe(-0.5);
    expect(snapToGrid(-1.26)).toBe(-1.5);
    // 恰好落在两个网格正中间时与 Math.round 同口径：向 +∞ 取整
    expect(snapToGrid(-1.75)).toBe(-1.5);
    expect(snapToGrid(1.75)).toBe(2);
  });

  it('不产生 -0（Object.is 检查）', () => {
    expect(Object.is(snapToGrid(-0.1), 0)).toBe(true);
    expect(Object.is(snapToGrid(-0), 0)).toBe(true);
  });

  it('消除浮点尾差（0.1 步长下 0.3 仍是 0.3）', () => {
    expect(snapToGrid(0.3, 0.1)).toBe(0.3);
    expect(snapToGrid(0.7, 0.1)).toBe(0.7);
    expect(snapToGrid(2.5, 0.5)).toBe(2.5);
  });

  it('支持自定义步长', () => {
    expect(snapToGrid(0.3, 0.25)).toBe(0.25);
    expect(snapToGrid(0.4, 0.25)).toBe(0.5);
    expect(snapToGrid(1.1, 1)).toBe(1);
  });

  it('非有限值与非法步长安全回落到 0', () => {
    expect(snapToGrid(Number.NaN)).toBe(0);
    expect(snapToGrid(Number.POSITIVE_INFINITY)).toBe(0);
    expect(snapToGrid(1.2, 0)).toBe(0);
    expect(snapToGrid(1.2, -0.5)).toBe(0);
    expect(snapToGrid(1.2, Number.NaN)).toBe(0);
  });

  it('snapSitePoint 对 x/z 同时吸附且幂等', () => {
    const snapped = snapSitePoint({ x: 1.26, z: -2.74 });
    expect(snapped).toEqual({ x: 1.5, z: -2.5 });
    expect(snapSitePoint(snapped)).toEqual(snapped);
    expect(snapSitePoint({ x: 1.1, z: 1.1 }, 1)).toEqual({ x: 1, z: 1 });
  });
});

describe('wallLength / isDrawableWall：墙段有效性', () => {
  it('长度按欧氏距离计算', () => {
    expect(wallLength({ x: 0, z: 0 }, { x: 3, z: 4 })).toBe(5);
    expect(wallLength({ x: 0, z: 0 }, { x: 0, z: 0 })).toBe(0);
  });

  it('最短墙段为 0.5m（网格吸附后非零即合法）', () => {
    expect(SITE_MIN_WALL_M).toBe(0.5);
    expect(isDrawableWall({ x: 0, z: 0 }, { x: 0.5, z: 0 })).toBe(true);
    expect(isDrawableWall({ x: 0, z: 0 }, { x: 0, z: 0.5 })).toBe(true);
    expect(isDrawableWall({ x: 0, z: 0 }, { x: 0.5, z: 0.5 })).toBe(true);
    expect(isDrawableWall({ x: 0, z: 0 }, { x: 0.49, z: 0 })).toBe(false);
    expect(isDrawableWall({ x: 1, z: 1 }, { x: 1, z: 1 })).toBe(false);
  });
});

describe('rectFromDrag：拖拽矩形（中心 + 宽深）', () => {
  it('任意拖拽方向都归一化成 min/max，中心与宽深正确', () => {
    expect(rectFromDrag({ x: 2, z: 3 }, { x: 0, z: 1 })).toEqual({
      x: 1,
      z: 2,
      widthM: 2,
      depthM: 2,
    });
    expect(rectFromDrag({ x: 0, z: 1 }, { x: 2, z: 3 })).toEqual({
      x: 1,
      z: 2,
      widthM: 2,
      depthM: 2,
    });
  });

  it('负坐标与不同宽深', () => {
    expect(rectFromDrag({ x: -1.5, z: -2 }, { x: -0.5, z: -0.5 })).toEqual({
      x: -1,
      z: -1.25,
      widthM: 1,
      depthM: 1.5,
    });
  });

  it('吸附后的 0.5m 网格拖拽得到半米中心', () => {
    expect(rectFromDrag({ x: 0, z: 0 }, { x: 0.5, z: 0.5 })).toEqual({
      x: 0.25,
      z: 0.25,
      widthM: 0.5,
      depthM: 0.5,
    });
  });

  it('小于最小边长（默认 0.4m）返回 null', () => {
    expect(SITE_MIN_OBSTACLE_M).toBe(0.4);
    expect(rectFromDrag({ x: 0, z: 0 }, { x: 0.3, z: 2 })).toBeNull();
    expect(rectFromDrag({ x: 0, z: 0 }, { x: 2, z: 0.3 })).toBeNull();
    expect(rectFromDrag({ x: 0, z: 0 }, { x: 0, z: 0 })).toBeNull();
  });

  it('恰好 0.4m 视为合法（含浮点容差）', () => {
    expect(rectFromDrag({ x: 0, z: 0 }, { x: 0.4, z: 0.4 })).toEqual({
      x: 0.2,
      z: 0.2,
      widthM: 0.4,
      depthM: 0.4,
    });
    // 0.5 - 0.1 在浮点下是 0.4，不能被容差误杀
    expect(rectFromDrag({ x: 0.1, z: 0.1 }, { x: 0.5, z: 0.5 })).not.toBeNull();
  });

  it('可自定义最小边长', () => {
    expect(rectFromDrag({ x: 0, z: 0 }, { x: 0.4, z: 2 }, 0.5)).toBeNull();
    expect(rectFromDrag({ x: 0, z: 0 }, { x: 0.5, z: 0.5 }, 0.5)).not.toBeNull();
  });

  it('非有限输入返回 null', () => {
    expect(rectFromDrag({ x: Number.NaN, z: 0 }, { x: 1, z: 1 })).toBeNull();
    expect(rectFromDrag({ x: 0, z: 0 }, { x: 1, z: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it('minSize=0 时零面积拖拽返回零尺寸矩形（预览用）', () => {
    const zero = rectFromDrag({ x: 1, z: 1 }, { x: 1, z: 1 }, 0);
    expect(zero).toEqual({ x: 1, z: 1, widthM: 0, depthM: 0 });
    expect(rectFromDrag({ x: 1, z: 1 }, { x: 1, z: 1 }, 0.001)).toBeNull();
  });
});

describe('wallBoxTransform：墙段 → 盒体变换', () => {
  it('沿 +X 的墙：中心在段中点、y = height/2、yaw = 0', () => {
    const t = wallBoxTransform({ x: 0, z: 0 }, { x: 4, z: 0 }, 2.8, 0.2);
    expect(t.position).toEqual({ x: 2, y: 1.4, z: 0 });
    expect(t.yaw).toBeCloseTo(0, 12);
    expect(t.lengthM).toBe(4);
    expect(t.heightM).toBe(2.8);
    expect(t.thicknessM).toBe(0.2);
  });

  it('沿 +Z 的墙：yaw = -π/2，旋转后本地 +X 指向 +Z', () => {
    const t = wallBoxTransform({ x: 0, z: 0 }, { x: 0, z: 4 }, 2.8, 0.2);
    expect(t.position).toEqual({ x: 0, y: 1.4, z: 2 });
    expect(t.yaw).toBeCloseTo(-Math.PI / 2, 12);
    // rotateY(yaw) 把本地 +X 映射到 (cos yaw, 0, -sin yaw)
    expect(Math.cos(t.yaw)).toBeCloseTo(0, 12);
    expect(-Math.sin(t.yaw)).toBeCloseTo(1, 12);
  });

  it('反向墙段（b→a）朝向相反', () => {
    const forward = wallBoxTransform({ x: 0, z: 0 }, { x: 4, z: 0 }, 2.8, 0.2);
    const backward = wallBoxTransform({ x: 4, z: 0 }, { x: 0, z: 0 }, 2.8, 0.2);
    expect(backward.position).toEqual(forward.position);
    expect(Math.abs(backward.yaw)).toBeCloseTo(Math.PI, 12);
    expect(Math.cos(backward.yaw)).toBeCloseTo(-1, 12);
    expect(-Math.sin(backward.yaw)).toBeCloseTo(0, 12);
  });

  it('斜墙：yaw 使本地 +X 指向 a→b 方向，长度正确', () => {
    const t = wallBoxTransform({ x: 1, z: 1 }, { x: 3, z: 5 }, 2, 0.1);
    const len = Math.hypot(2, 4);
    expect(t.lengthM).toBeCloseTo(len, 12);
    expect(t.position).toEqual({ x: 2, y: 1, z: 3 });
    expect(Math.cos(t.yaw)).toBeCloseTo(2 / len, 12);
    expect(-Math.sin(t.yaw)).toBeCloseTo(4 / len, 12);
  });

  it('零长度墙不产生 NaN（yaw 为 0）', () => {
    const t = wallBoxTransform({ x: 2, z: 2 }, { x: 2, z: 2 }, 2.8, 0.2);
    expect(t.lengthM).toBe(0);
    expect(Number.isNaN(t.yaw)).toBe(false);
    expect(t.yaw).toBe(0);
  });
});

describe('deviceSitePosition：设备 3D 投影', () => {
  it('AP：世界坐标 /20 + 约定高度 2.6m', () => {
    expect(deviceSitePosition(device({ x: 200, y: 100, kind: 'ap' }))).toEqual({
      x: 10,
      y: 2.6,
      z: 5,
    });
  });

  it('基站 3.0m，其余常见设备取 schema 约定值', () => {
    expect(deviceSitePosition(device({ x: 0, y: 0, kind: 'base-station' })).y).toBe(3);
    expect(deviceSitePosition(device({ x: 0, y: 0, kind: 'computer' })).y).toBe(1.1);
    expect(deviceSitePosition(device({ x: 0, y: 0, kind: 'mobile' })).y).toBe(1.1);
    expect(deviceSitePosition(device({ x: 0, y: 0, kind: 'rack' })).y).toBe(1);
    expect(deviceSitePosition(device({ x: 0, y: 0, kind: 'switch' })).y).toBe(1.2);
    expect(deviceSitePosition(device({ x: 0, y: 0, kind: 'ont' })).y).toBe(1.2);
    expect(deviceSitePosition(device({ x: 0, y: 0, kind: 'cloud' })).y).toBe(1.5);
  });

  it('与 schema 的 deviceElevationM 保持同口径', () => {
    for (const kind of ['ap', 'base-station', 'router', 'switch', 'olt', 'cloud', 'embedded'] as const) {
      expect(deviceSitePosition(device({ x: 0, y: 0, kind })).y).toBe(deviceElevationM(kind));
    }
  });

  it('devicePlacements 优先于 2D 投影（可覆盖高度）；没有覆盖的设备仍按原投影', () => {
    const site: Site = {
      version: SITE_VERSION,
      walls: [],
      obstacles: [],
      devicePlacements: {
        'dev-placed': { x: 3, z: 4 },
        'dev-height': { x: 7, z: 8, elevationM: 0.8 },
      },
    };
    expect(
      deviceSitePosition(device({ id: 'dev-placed', x: 200, y: 100, kind: 'ap' }), site),
    ).toEqual({ x: 3, y: 2.6, z: 4 });
    expect(
      deviceSitePosition(device({ id: 'dev-height', x: 0, y: 0, kind: 'computer' }), site),
    ).toEqual({ x: 7, y: 0.8, z: 8 });
    expect(
      deviceSitePosition(device({ id: 'dev-projected', x: 200, y: 100, kind: 'ap' }), site),
    ).toEqual({ x: 10, y: 2.6, z: 5 });
  });
});

describe('obstacleDimensions：障碍物尺寸兜底', () => {
  it('合法尺寸原样返回', () => {
    expect(obstacleDimensions({ kind: 'shelf', widthM: 3, depthM: 1, heightM: 1.5 })).toEqual({
      widthM: 3,
      depthM: 1,
      heightM: 1.5,
    });
  });

  it('缺失 / 非正 / 非有限字段回落到该 kind 的默认尺寸', () => {
    for (const kind of ['shelf', 'rack', 'block'] as const) {
      const def = SITE_OBSTACLE_DEFAULTS[kind];
      expect(obstacleDimensions({ kind, widthM: 0, depthM: -1, heightM: Number.NaN })).toEqual({
        widthM: def.widthM,
        depthM: def.depthM,
        heightM: def.heightM,
      });
    }
  });

  it('只替换非法字段，合法字段保留', () => {
    expect(obstacleDimensions({ kind: 'rack', widthM: 1.2, depthM: 0, heightM: 2.4 })).toEqual({
      widthM: 1.2,
      depthM: SITE_OBSTACLE_DEFAULTS.rack.depthM,
      heightM: 2.4,
    });
  });
});

describe('computeSiteBounds：场景取景范围', () => {
  it('空场景回落默认 10m × 10m，并标记 hasContent=false', () => {
    const bounds = computeSiteBounds(site([]), []);
    expect(bounds).toMatchObject({
      ...SITE_DEFAULT_BOUNDS,
      width: 10,
      depth: 10,
      centerX: 0,
      centerZ: 0,
      hasContent: false,
    });
    expect(bounds.maxHeight).toBeGreaterThan(0);
  });

  it('墙体范围包含厚度的一半，高度计入 maxHeight', () => {
    const bounds = computeSiteBounds(
      site([wall({ a: { x: -1, z: 0 }, b: { x: 3, z: 0 }, thicknessM: 0.2, heightM: 2.8 })]),
      [],
    );
    expect(bounds.minX).toBeCloseTo(-1.1, 10);
    expect(bounds.maxX).toBeCloseTo(3.1, 10);
    expect(bounds.minZ).toBeCloseTo(-0.1, 10);
    expect(bounds.maxZ).toBeCloseTo(0.1, 10);
    expect(bounds.width).toBeCloseTo(4.2, 10);
    expect(bounds.depth).toBeCloseTo(0.2, 10);
    expect(bounds.centerX).toBeCloseTo(1, 10);
    expect(bounds.centerZ).toBeCloseTo(0, 10);
    expect(bounds.maxHeight).toBe(2.8);
    expect(bounds.hasContent).toBe(true);
  });

  it('障碍物范围按中心 ± 宽深/2', () => {
    const bounds = computeSiteBounds(
      site([], [obstacle({ x: 5, z: 5, widthM: 2, depthM: 1, heightM: 1.2 })]),
      [],
    );
    expect(bounds.minX).toBe(4);
    expect(bounds.maxX).toBe(6);
    expect(bounds.minZ).toBe(4.5);
    expect(bounds.maxZ).toBe(5.5);
    expect(bounds.maxHeight).toBe(1.2);
  });

  it('设备按 2D 投影 /20 计入，并加 0.3m 半径与约定高度', () => {
    const bounds = computeSiteBounds(site([]), [device({ x: 200, y: 100, kind: 'ap' })]);
    expect(bounds.minX).toBeCloseTo(9.7, 10);
    expect(bounds.maxX).toBeCloseTo(10.3, 10);
    expect(bounds.minZ).toBeCloseTo(4.7, 10);
    expect(bounds.maxZ).toBeCloseTo(5.3, 10);
    expect(bounds.maxHeight).toBeCloseTo(2.9, 10);
  });

  it('墙 + 障碍物 + 设备取并集', () => {
    const bounds = computeSiteBounds(
      site(
        [wall({ a: { x: 0, z: 0 }, b: { x: 4, z: 0 } })],
        [obstacle({ x: 2, z: -3, widthM: 1, depthM: 1, heightM: 2.2 })],
      ),
      [device({ x: -100, y: 200, kind: 'computer' })],
    );
    expect(bounds.minX).toBeCloseTo(-5.3, 10);
    expect(bounds.maxX).toBeCloseTo(4.1, 10);
    expect(bounds.minZ).toBeCloseTo(-3.5, 10);
    expect(bounds.maxZ).toBeCloseTo(10.3, 10);
    expect(bounds.maxHeight).toBe(2.8);
    expect(bounds.hasContent).toBe(true);
  });

  it('接受任意可迭代的设备集合（如 Map.values()）', () => {
    const devices = new Map([['d1', device({ x: 0, y: 0, kind: 'ap' })]]);
    const bounds = computeSiteBounds(site([]), devices.values());
    expect(bounds.minX).toBeCloseTo(-0.3, 10);
    expect(bounds.maxX).toBeCloseTo(0.3, 10);
    expect(bounds.hasContent).toBe(true);
  });

  it('忽略非有限坐标；全部无效时回落默认范围', () => {
    const bad = computeSiteBounds(
      site(
        [wall({ a: { x: Number.NaN, z: 0 }, b: { x: 1, z: Number.NaN } })],
        [obstacle({ x: Number.POSITIVE_INFINITY, z: 0 })],
      ),
      [device({ x: Number.NaN, y: 0, kind: 'ap' })],
    );
    expect(bad.hasContent).toBe(false);
    expect(bad.minX).toBe(SITE_DEFAULT_BOUNDS.minX);
    expect(bad.maxX).toBe(SITE_DEFAULT_BOUNDS.maxX);
  });

  it('墙体厚度/高度非法时使用兜底，不产生 NaN', () => {
    const bounds = computeSiteBounds(
      site([wall({ a: { x: 0, z: 0 }, b: { x: 2, z: 0 }, thicknessM: 0, heightM: -1 })]),
      [],
    );
    expect(bounds.minX).toBeCloseTo(-0.1, 10);
    expect(bounds.maxX).toBeCloseTo(2.1, 10);
    expect(Number.isFinite(bounds.maxHeight)).toBe(true);
    expect(bounds.maxHeight).toBeGreaterThanOrEqual(1);
  });
});

describe('材质色来源（schema 契约自检）', () => {
  it('SITE_MATERIALS 六种材质均有可用的 3D 视觉色', () => {
    expect(Object.keys(SITE_MATERIALS).sort()).toEqual([
      'brick',
      'concrete',
      'drywall',
      'glass',
      'metal',
      'wood',
    ]);
    for (const meta of Object.values(SITE_MATERIALS)) {
      expect(meta.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
