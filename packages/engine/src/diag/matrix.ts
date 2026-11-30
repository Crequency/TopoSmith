/**
 * 批量可达性矩阵（FR-21）
 *
 * 设备视角：给一组源设备与一组目标设备，一次算出 **源 × 目标** 的可达性。
 * 这是纯函数：输入 World 与设备 id，输出结构化矩阵；文案留给 UI，
 * 每个单元格携带与 `ping` 同构的 `DiagResult`，点开即复用现有证据链渲染。
 *
 * 确定性（docs/07-diagnostics.md §7）：
 *  · 输入先**去重**再按设备 id 的**码点序**排序（不用 localeCompare，避免受运行环境 locale 影响）；
 *  · 单元格按「源 id 升序 → 目标 id 升序」行优先排列；
 *  · 原因码聚合按数量降序、原因码码点序升序排列；
 *  · 不读时钟、不用随机数，同一 World + 同一输入两次调用结果逐字节一致。
 */

import type { World } from '../model';
import type { ReasonCode } from './reasons';
import { mkStep } from './reasons';
import { trace } from './trace';
import type { DiagResult } from './types';

/**
 * 批量推演的规模上限（源 × 目标）。
 *
 * 2500 对是"20×20 的 6 倍以上"，足够覆盖一次排障里的设备分组；
 * 再大就会把浏览器主线程卡住，而且矩阵本身也失去可读性。
 */
export const MAX_BATCH_PAIRS = 2500;

export interface BatchDeviceRef {
  id: string;
  name: string;
}

export interface BatchTargetRef extends BatchDeviceRef {
  /** 主地址；目标设备没有可用地址时为 null（单元格会给出失败原因） */
  ip: string | null;
}

export interface BatchCell {
  srcId: string;
  srcName: string;
  dstId: string;
  dstName: string;
  dstIp: string | null;
  ok: boolean;
  /** 成功为 `OK`；失败取证据链首条 error 的原因码 */
  reason: ReasonCode;
  /** 与 ping 同构（裁剪掉 HOP 步骤），供 UI 复用现有证据链渲染 */
  result: DiagResult;
}

export interface BatchFailureGroup {
  reason: ReasonCode;
  count: number;
}

export interface BatchMatrix {
  /** 按设备 id 码点序升序 */
  sources: BatchDeviceRef[];
  /** 按设备 id 码点序升序 */
  targets: BatchTargetRef[];
  /** 行优先：sources[0] × targets[0..n]，再 sources[1] × … */
  cells: BatchCell[];
  okCount: number;
  failCount: number;
  /** 失败按原因码聚合；数量降序，数量相同时原因码升序 */
  failuresByReason: BatchFailureGroup[];
}

export interface BatchMatrixRejection {
  ok: false;
  code: 'TOO_MANY_PAIRS';
  pairCount: number;
  maxPairs: number;
}

export type BatchMatrixOutcome =
  | { ok: true; matrix: BatchMatrix }
  | BatchMatrixRejection;

/** 设备 id 的码点序比较：与运行环境的 locale 无关，保证跨机器一致 */
function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortedUniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids)].sort(compareId);
}

function targetRef(world: World, id: string): BatchTargetRef {
  const device = world.devices.get(id);
  if (!device) return { id, name: id, ip: null };
  const ip = world.addresses.get(id)?.[0]?.ip ?? null;
  return { id, name: device.name, ip };
}

/** 目标没有地址 / 设备不存在：不跑 trace，直接给出一条可解释的失败证据链 */
function targetFailure(target: BatchTargetRef, exists: boolean): DiagResult {
  const detail = exists
    ? `目标设备「${target.name}」没有可用地址（未配置 IP，也没有 DHCP 租约），无法作为通信目标。` +
      '请先在设备面板里补一个地址，或确认它所在广播域里有可用的 DHCP 服务器。'
    : `目标设备 ${target.id} 不存在（可能已被删除）。`;
  return {
    kind: 'ping',
    ok: false,
    summary: exists
      ? `${target.name} 没有可用地址，无法作为目标。`
      : `目标设备 ${target.id} 不存在。`,
    steps: [mkStep('DST_INVALID', 'error', detail, { deviceId: target.id })],
    hops: [],
  };
}

function buildCell(world: World, source: BatchDeviceRef, target: BatchTargetRef): BatchCell {
  const base = {
    srcId: source.id,
    srcName: source.name,
    dstId: target.id,
    dstName: target.name,
    dstIp: target.ip,
  };

  if (target.ip === null) {
    const result = targetFailure(target, world.devices.has(target.id));
    return { ...base, ok: false, reason: 'DST_INVALID', result };
  }

  const tr = trace(world, source.id, target.ip);
  const result: DiagResult = {
    kind: 'ping',
    ok: tr.ok,
    summary: tr.summary,
    // 与 diag/index.ts 的 ping 输出保持一致：只裁剪逐跳过程步骤（HOP）
    steps: tr.steps.filter((step) => step.code !== 'HOP'),
    hops: tr.hops,
  };
  const firstError = result.steps.find((step) => step.level === 'error');

  return {
    ...base,
    ok: result.ok,
    reason: result.ok ? 'OK' : (firstError?.code ?? 'NO_ROUTE'),
    result,
  };
}

/**
 * 批量可达性矩阵。
 *
 * 空输入是合法的：返回 0 对空矩阵（不是错误）。
 * 超过 `MAX_BATCH_PAIRS` 时**拒绝**并且不做部分推演 —— 半张矩阵比没有矩阵更容易误导人。
 */
export function batchReachability(
  world: World,
  sourceIds: readonly string[],
  targetIds: readonly string[],
): BatchMatrixOutcome {
  const srcIds = sortedUniqueIds(sourceIds);
  const dstIds = sortedUniqueIds(targetIds);
  const pairCount = srcIds.length * dstIds.length;

  if (pairCount > MAX_BATCH_PAIRS) {
    return { ok: false, code: 'TOO_MANY_PAIRS', pairCount, maxPairs: MAX_BATCH_PAIRS };
  }

  const sources: BatchDeviceRef[] = srcIds.map((id) => ({
    id,
    name: world.devices.get(id)?.name ?? id,
  }));
  const targets: BatchTargetRef[] = dstIds.map((id) => targetRef(world, id));

  const cells: BatchCell[] = [];
  for (const source of sources) {
    for (const target of targets) {
      cells.push(buildCell(world, source, target));
    }
  }

  let okCount = 0;
  const failureCounts = new Map<ReasonCode, number>();
  for (const cell of cells) {
    if (cell.ok) {
      okCount += 1;
      continue;
    }
    failureCounts.set(cell.reason, (failureCounts.get(cell.reason) ?? 0) + 1);
  }

  const failuresByReason: BatchFailureGroup[] = [...failureCounts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || compareId(a.reason, b.reason));

  return {
    ok: true,
    matrix: {
      sources,
      targets,
      cells,
      okCount,
      failCount: cells.length - okCount,
      failuresByReason,
    },
  };
}
