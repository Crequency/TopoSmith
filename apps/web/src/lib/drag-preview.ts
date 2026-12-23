/**
 * 拖动预览世界（纯函数）
 *
 * 拖动设备时**不写 store**：每帧写一次 store 会让所有订阅 `world` 的面板
 * （节点树、检查器、诊断）整棵重渲染，实测占掉拖动帧时间的一半以上
 * （810 台场景：每帧 store 写入 51 ms vs 纯绘制 24 ms，见 .meta 的基线报告）。
 *
 * 于是画布自己维护"拖动中的临时坐标"，绘制时用一个**只替换被移动设备**的
 * World 视图来画：链路由 device id 查设备坐标，因此连线、端口、标签都会跟着走，
 * 而 store 只在松手时写一次。
 *
 * 这个模块只做"坐标覆盖"，**故意不包含** store 里的两条副作用：
 *   1. 拖出机柜自动下架 —— 松手时由 store.moveDevices 处理；
 *   2. 历史事务（begin/commit）—— 松手时由 Canvas 提交一条历史。
 * 因此拖动过程中的画面是"松手后会发生什么"的预览，而不是另一套语义。
 *
 * 坐标取整与"机柜带着柜内设备走"的顺序都必须与 store.moveDevices 完全一致，
 * 否则松手瞬间会跳一下（`drag-preview.test.ts` 逐条对着 store 的实现断言）。
 */

import type { Device } from '@toposmith/schema';
import type { World } from '@toposmith/anvil';

export interface DeviceMove {
  deviceId: string;
  x: number;
  y: number;
}

/** 拖动起点 + 位移 + 吸附补偿 → 一次落位所需的 moves（与旧实现每帧的入参同构） */
export function dragMoves(
  origins: readonly { deviceId: string; x: number; y: number }[],
  dx: number,
  dy: number,
  snapDx = 0,
  snapDy = 0,
): DeviceMove[] {
  return origins.map((origin) => ({
    deviceId: origin.deviceId,
    x: origin.x + dx + snapDx,
    y: origin.y + dy + snapDy,
  }));
}

/**
 * 把 moves 叠加到 World 上，返回**新的 World 视图**（不改动入参）。
 *
 * 只克隆被移动的设备对象与两个容器（devices Map、ordered 数组），
 * 链路 / 地址 / 租约等派生数据全部复用 —— 与 store.mutatePositions 同一套依据：
 * 设备坐标不参与任何派生数据。
 */
export function previewWorld(world: World, moves: readonly DeviceMove[]): World {
  const positions = new Map<string, { x: number; y: number }>();
  const deltas = new Map<string, { dx: number; dy: number }>();

  for (const move of moves) {
    const device = world.devices.get(move.deviceId);
    if (!device) continue;
    const x = Math.round(move.x);
    const y = Math.round(move.y);
    positions.set(device.id, { x, y });
    deltas.set(device.id, { dx: x - device.x, dy: y - device.y });
  }
  if (positions.size === 0) return world;

  // 机柜移动时带着柜内设备一起走（顺序与 store.moveDevices 一致：先落位，再带柜）
  for (const [id, delta] of deltas) {
    const device = world.devices.get(id);
    if (!device?.rack || (delta.dx === 0 && delta.dy === 0)) continue;
    for (const child of world.ordered) {
      if (child.mount?.rackId !== id) continue;
      const at = positions.get(child.id) ?? { x: child.x, y: child.y };
      positions.set(child.id, { x: at.x + delta.dx, y: at.y + delta.dy });
    }
  }

  const devices = new Map<string, Device>(world.devices);
  const ordered = world.ordered.map((device) => {
    const at = positions.get(device.id);
    if (!at || (at.x === device.x && at.y === device.y)) return device;
    const next: Device = { ...device, x: at.x, y: at.y };
    devices.set(next.id, next);
    return next;
  });

  return { ...world, devices, ordered };
}
