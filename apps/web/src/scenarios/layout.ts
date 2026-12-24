/**
 * 预置场景排版常数与助手（Issue #8 方向 4）
 *
 * 预置坐标必须按**真实卡片足迹**来排：
 *   · 4U 卡片 152×86；OLT / 4G / 5G 基站是 catalog 默认的 8U 框式设备，卡片高 178；
 *   · 上架卡片宽 250，由机柜导轨决定；机柜外框 310 宽（RACK_W）。
 *
 * 旧坐标是按 152×86 写的，8U 设备一旦变高就会压到下方卡片、列内间距也不一致。
 * 这里把网格约定集中到一处：卡片间距 24、列/行步长按标准卡片推、逻辑阶段之间 96、
 * 画布左上留白 48。所有数值都是 8 的倍数（画布吸附网格是 8）。
 */
import {
  DEFAULT_RACK_UNITS,
  NODE_H,
  NODE_W,
  cardHeightOf,
  cardWidthOf,
  type Device,
} from '@toposmith/schema';
import { rackMountPosition } from '../lib/geometry';

/** 画布左上留白（世界坐标） */
export const LAYOUT_X = 48;
export const LAYOUT_Y = 48;
/** 同一组/列内相邻卡片的标准间隙 */
export const CARD_GAP = 24;
/** 逻辑阶段（接入 → 汇聚 → 终端）之间的列间隙 */
export const STAGE_GAP = 96;
/**
 * 强关联的成对列（AP ↔ 它的无线终端 / 两个楼层的接入交换机）之间的列间隙。
 * 这两列之间要画无线标签或两根冗余跳线，比普通 24 的卡片间隙宽一档（160 = 20×8）。
 */
export const PAIR_GAP = 160;
/** 标准卡片（4U）的列步长 / 行步长 */
export const COL_STEP = NODE_W + CARD_GAP;
export const ROW_STEP = NODE_H + CARD_GAP;

/**
 * 把一列设备沿 `x` 自上而下摆放，卡片间隙为 `gap`（按各自真实卡片高度推进，
 * 所以 8U 设备会自动占掉它真实的高度）。返回最后一台设备的底边 Y。
 */
export function placeStack(devices: Device[], x: number, y: number, gap = CARD_GAP): number {
  let cursor = y;
  for (const device of devices) {
    device.x = x;
    device.y = cursor;
    cursor += cardHeightOf(device) + gap;
  }
  return cursor - gap;
}

/**
 * 把一行设备沿 `y` 自左向右摆放，卡片间隙为 `gap`（按真实卡片宽度推进）。
 * 返回最后一台设备的右边 X。
 */
export function placeRow(devices: Device[], x: number, y: number, gap = CARD_GAP): number {
  let cursor = x;
  for (const device of devices) {
    device.x = cursor;
    device.y = y;
    cursor += cardWidthOf(device) + gap;
  }
  return cursor - gap;
}

/**
 * 上架：U 位从 1 开始，坐标由机柜几何算出 —— 与 UI 拖放上架是同一套几何
 * （`rackMountPosition`），不再手写 `rack.y + 32 + 12 + …` 那套容易和真实落位差 9 的公式。
 */
export function mountInRack(device: Device, rack: Device, startU: number): void {
  device.mount = { rackId: rack.id, startU };
  const position = rackMountPosition(rack, startU, device.rackUnits ?? DEFAULT_RACK_UNITS);
  device.x = position.x;
  device.y = position.y;
}
