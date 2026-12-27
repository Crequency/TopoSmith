/**
 * 三个典型预置场景的真实比例 3D 空间（Issue #12 / D-82）。
 *
 * 2D 拓扑坐标是示意图（世界单位 / 20 后跨度很大，机柜还会被放大），所以这里用
 * `site.devicePlacements` 把设备放进真实比例的住宅 / 办公室 / 教学楼，墙与家具作为
 * 3D 空间积木；2D 设备坐标、链路与诊断行为保持不变。
 *
 * 口径：米制、地面 y=0；墙体默认 2.8m 高（外墙略高），玻璃隔断较薄；障碍物为轴对齐盒体。
 * 每套场景都保证至少两条无线链路穿过墙/隔断（详情见 site-presets.test）。
 */
import {
  SITE_VERSION,
  type Site,
  type SiteDevicePlacement,
  type SiteMaterialId,
  type SiteObstacle,
  type SiteObstacleKind,
  type SiteWall,
} from '@toposmith/schema';

function wall(
  id: string,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  material: SiteMaterialId = 'drywall',
  heightM = 2.8,
  thicknessM = 0.2,
): SiteWall {
  return { id, a: { x: ax, z: az }, b: { x: bx, z: bz }, heightM, thicknessM, material };
}

function obstacle(
  id: string,
  kind: SiteObstacleKind,
  name: string,
  x: number,
  z: number,
  widthM: number,
  depthM: number,
  heightM: number,
  material: SiteMaterialId = 'wood',
): SiteObstacle {
  return { id, kind, name, x, z, widthM, depthM, heightM, material };
}

/** 只写 x/z 的简洁落位表；返回 Record<deviceId, placement> */
function placements(map: Record<string, [number, number]>): Record<string, SiteDevicePlacement> {
  return Object.fromEntries(Object.entries(map).map(([id, [x, z]]) => [id, { x, z }]));
}

/** 家庭网络：14 × 10m 两室一厅；客厅 AP → 书房笔记本 / 卧室手机 均穿玻璃隔断 + 干墙 */
export function buildHomeSite(): Site {
  const walls: SiteWall[] = [
    wall('home-ext-s', 0, 0, 14, 0, 'concrete', 3.0, 0.25),
    wall('home-ext-e', 14, 0, 14, 10, 'concrete', 3.0, 0.25),
    wall('home-ext-n', 14, 10, 0, 10, 'concrete', 3.0, 0.25),
    wall('home-ext-w', 0, 10, 0, 0, 'concrete', 3.0, 0.25),
    wall('home-x5-study', 5, 0, 5, 8.5, 'drywall'),
    wall('home-x5-tail', 5, 9.5, 5, 10, 'drywall'),
    wall('home-z5-study-bed', 0, 5, 4, 5, 'drywall'),
    wall('home-glass-partition', 8, 4, 8, 8, 'glass', 2.6, 0.08),
  ];
  const obstacles: SiteObstacle[] = [
    obstacle('home-sofa', 'block', '客厅沙发', 11.8, 7.2, 2.4, 0.9, 0.8, 'wood'),
    obstacle('home-coffee-table', 'block', '茶几', 11.2, 5.2, 1.2, 0.7, 0.45, 'wood'),
    obstacle('home-tv-cabinet', 'block', '电视柜', 12.8, 3.2, 0.5, 1.8, 0.6, 'wood'),
    obstacle('home-study-desk', 'block', '书桌', 2.2, 2.0, 2.0, 0.7, 0.75, 'wood'),
    obstacle('home-bookshelf', 'shelf', '书柜', 0.6, 6.2, 0.4, 1.6, 1.8, 'wood'),
    obstacle('home-bed', 'block', '双人床', 2.4, 8.9, 1.8, 2.0, 0.5, 'wood'),
    obstacle('home-wardrobe', 'block', '衣柜', 4.2, 8.8, 0.8, 0.6, 2.0, 'wood'),
  ];
  return {
    version: SITE_VERSION,
    walls,
    obstacles,
    devicePlacements: placements({
      'dev-cloud': [12.4, 1.2],
      'dev-olt': [12.4, 2.0],
      'dev-ont': [6.2, 1.2],
      'dev-sw': [4.0, 1.2],
      'dev-ap': [12.0, 6.2],
      'dev-pc': [1.8, 1.6],
      'dev-nas': [1.8, 3.2],
      'dev-srv': [4.0, 4.0],
      'dev-laptop': [2.2, 2.8],
      'dev-phone': [2.2, 7.5],
    }),
  };
}

/** 小微企业办公网：18 × 12m；开放办公区 + 玻璃会议室 + 机房 + 走廊；AP→笔记本穿玻璃，AP→手机穿机房干墙 */
export function buildOfficeSite(): Site {
  const walls: SiteWall[] = [
    wall('office-ext-s', 0, 0, 18, 0, 'concrete', 3.0, 0.25),
    wall('office-ext-e', 18, 0, 18, 12, 'concrete', 3.0, 0.25),
    wall('office-ext-n', 18, 12, 0, 12, 'concrete', 3.0, 0.25),
    wall('office-ext-w', 0, 12, 0, 0, 'concrete', 3.0, 0.25),
    wall('office-server-west', 11, 1.2, 11, 4.5, 'drywall'),
    wall('office-meeting-west-glass', 11, 4.5, 11, 7.4, 'glass', 2.7, 0.08),
    wall('office-corridor-west', 11, 9.5, 11, 12, 'drywall'),
    wall('office-server-meeting-a', 11, 4.5, 16, 4.5, 'drywall'),
    wall('office-server-meeting-b', 17, 4.5, 18, 4.5, 'drywall'),
    wall('office-meeting-corridor-a', 11, 8.5, 14, 8.5, 'glass', 2.7, 0.08),
    wall('office-meeting-corridor-b', 15, 8.5, 18, 8.5, 'glass', 2.7, 0.08),
  ];
  const obstacles: SiteObstacle[] = [
    obstacle('office-desk-a', 'block', '开放工位 A', 4.2, 2.2, 2.4, 1.0, 0.75, 'wood'),
    obstacle('office-desk-b', 'block', '开放工位 B', 4.2, 9.2, 2.4, 1.0, 0.75, 'wood'),
    obstacle('office-desk-c', 'block', '开放工位 C', 8.2, 6.0, 2.2, 1.0, 0.75, 'wood'),
    obstacle('office-file-cabinet', 'shelf', '文件柜', 0.6, 6.0, 0.5, 2.4, 1.9, 'metal'),
    obstacle('office-meeting-table', 'block', '会议桌', 14.5, 5.5, 3.2, 1.2, 0.75, 'wood'),
    obstacle('office-rack-a', 'rack', '网络机柜', 13.4, 1.5, 0.9, 0.9, 2.1, 'metal'),
    obstacle('office-rack-b', 'rack', '备用机柜', 16.4, 2.7, 0.9, 0.9, 2.1, 'metal'),
    obstacle('office-meeting-shelf', 'shelf', '资料架', 17.2, 6.3, 0.4, 1.4, 1.8, 'metal'),
    obstacle('office-reception', 'block', '前台', 8.0, 10.9, 2.2, 0.5, 1.0, 'wood'),
  ];
  return {
    version: SITE_VERSION,
    walls,
    obstacles,
    devicePlacements: placements({
      'dev-cloud': [17.0, 10.9],
      'dev-olt': [17.0, 9.7],
      'dev-ont': [15.5, 10.7],
      'dev-router': [12.2, 10.7],
      'dev-rack': [13.4, 1.5],
      'dev-sw': [14.8, 1.2],
      'dev-srv': [16.5, 1.4],
      'dev-ap': [5.5, 6.0],
      'dev-pc1': [2.2, 2.0],
      'dev-pc2': [2.2, 9.5],
      'dev-printer': [8.8, 2.4],
      'dev-nas': [8.8, 9.6],
      'dev-camera': [17.1, 11.5],
      'dev-laptop': [14.8, 6.6],
      'dev-phone': [14.5, 2.6],
    }),
  };
}

/** 园区无线：30 × 20m 单层教学楼/园区；2.4G/5G/6G 三个 AP 与四类终端，至少 3 条链路穿墙 */
export function buildCampusSite(): Site {
  const walls: SiteWall[] = [
    wall('campus-ext-s', 0, 0, 30, 0, 'concrete', 3.0, 0.25),
    wall('campus-ext-e', 30, 0, 30, 20, 'concrete', 3.0, 0.25),
    wall('campus-ext-n', 30, 20, 0, 20, 'concrete', 3.0, 0.25),
    wall('campus-ext-w', 0, 20, 0, 0, 'concrete', 3.0, 0.25),
    wall('campus-noc-east', 6, 0, 6, 6.5, 'drywall'),
    wall('campus-noc-south', 0, 8, 6, 8, 'drywall'),
    wall('campus-room-a-b', 17, 0, 17, 9.0, 'drywall'),
    wall('campus-room-a-b-tail', 17, 9.6, 17, 10, 'drywall'),
    wall('campus-room-ac-glass', 6, 10, 17, 10, 'glass', 2.7, 0.08),
    wall('campus-room-bc-a', 17, 10, 28, 10, 'drywall'),
    wall('campus-room-bc-b', 29.5, 10, 30, 10, 'drywall'),
  ];
  const obstacles: SiteObstacle[] = [
    obstacle('campus-locker', 'rack', '网络储物柜', 5.0, 1.0, 0.8, 0.8, 1.8, 'metal'),
    obstacle('campus-shelf-a', 'shelf', '书架 A', 8.0, 2.4, 0.5, 1.8, 1.8, 'metal'),
    obstacle('campus-desk-a', 'block', '讲台 A', 13.0, 3.0, 2.2, 0.8, 0.85, 'wood'),
    obstacle('campus-shelf-b', 'shelf', '书架 B', 26.5, 3.0, 0.5, 1.8, 1.8, 'metal'),
    obstacle('campus-bench-a', 'block', '实验台 A', 18.5, 17.5, 3.0, 0.9, 0.85, 'wood'),
    obstacle('campus-bench-b', 'block', '实验台 B', 13.5, 17.5, 3.0, 0.9, 0.85, 'wood'),
    obstacle('campus-shelf-c', 'shelf', '书架 C', 28.8, 15.0, 0.5, 1.8, 1.8, 'metal'),
  ];
  return {
    version: SITE_VERSION,
    walls,
    obstacles,
    devicePlacements: placements({
      'dev-cloud': [1.4, 1.4],
      'dev-olt': [1.4, 3.0],
      'dev-ont': [1.4, 5.0],
      'dev-router': [3.0, 5.8],
      'dev-sw': [4.6, 6.2],
      'dev-pc': [4.2, 2.5],
      'dev-ap-n': [11.5, 5.5],
      'dev-ap-ac': [22.0, 5.0],
      'dev-ap-be': [23.0, 15.5],
      'dev-phone': [20.0, 5.5],
      'dev-laptop': [10.0, 14.5],
      'dev-tablet': [27.0, 8.5],
      'dev-tablet-bad': [28.0, 7.5],
    }),
  };
}
