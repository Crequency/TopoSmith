/**
 * 连线两端的接入点（纯函数，无绘制依赖）
 *
 * 摆动物理每帧都要问 800 条线"两端接入点在哪、跨度多大"。
 * 原来借用 `linkPath`：它会采样 19 点贝塞尔、再算两次弧长比例（mid / labelPoint），
 * 而这批信息物理一个都用不到 —— 实测 807 条线每帧 2.3 ms 全花在这里。
 *
 * 本模块只算**端点**，口径与 `linkPath` 的 from/to 完全一致：
 *   · 有线：端口图元的接入点（端口中心正下方的卡片底边）；端口找不到时退回卡片底边中心；
 *   · 无线：两张卡片中心（无线没有"端口插头"的隐喻，波是从设备射向设备的）。
 * `link-path` 的单测同时断言两者数值相同（见 render/__tests__/link-path.test.ts）。
 */

import type { DerivedLink, World } from '@toposmith/anvil';
import { deviceCenter } from '@toposmith/schema';
import { cardHeightOf, cardWidthOf, type CardSized, type Point } from './geometry';
import { portGlyphOf } from './ports';

/** 卡片底边中心：端口图元缺失时的兜底接入点 */
function bottomCenter(device: CardSized & { x: number; y: number }): Point {
  return { x: device.x + cardWidthOf(device) / 2, y: device.y + cardHeightOf(device) };
}

export interface LinkEndpoints {
  from: Point;
  to: Point;
  /** 两端接入点的直线距离（世界单位）——摆动幅度按它缩放 */
  span: number;
}

/**
 * 连线两端接入点。
 *
 * `from` / `to` 与 `render/draw.ts` 里 `linkPath(...)` 的端点一致，
 * 只是不构造折线、不算标签位置。
 */
export function linkEndpoints(world: World, link: DerivedLink): LinkEndpoints | null {
  const deviceA = world.devices.get(link.a.deviceId);
  const deviceB = world.devices.get(link.b.deviceId);
  if (!deviceA || !deviceB) return null;

  let from: Point;
  let to: Point;
  if (link.family === 'wireless') {
    from = deviceCenter(deviceA);
    to = deviceCenter(deviceB);
  } else {
    const glyphA = portGlyphOf(deviceA, link.a.portId);
    const glyphB = portGlyphOf(deviceB, link.b.portId);
    from = glyphA ? { x: glyphA.centerX, y: glyphA.anchorY } : bottomCenter(deviceA);
    to = glyphB ? { x: glyphB.centerX, y: glyphB.anchorY } : bottomCenter(deviceB);
  }

  return { from, to, span: Math.hypot(to.x - from.x, to.y - from.y) };
}
