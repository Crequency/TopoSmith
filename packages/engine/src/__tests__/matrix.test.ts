/**
 * 批量可达性矩阵单测（FR-21）
 *
 * 断言的是**原因码与顺序**，不是中文文案（docs/07-diagnostics.md §1）：
 * 全通 / 部分失败 / 原因码聚合 / 确定性 / 超限拒绝 / 空输入 / 排序去重。
 */

import { describe, expect, it } from 'vitest';
import { instantiate } from '@toposmith/catalog';
import { SCHEMA_VERSION, type Cable, type Scenario } from '@toposmith/schema';
import { buildWorld } from '../model';
import {
  MAX_BATCH_PAIRS,
  batchReachability,
  type BatchMatrix,
  type BatchMatrixOutcome,
} from '../diag';

/* ────────────────────────────── 测试夹具 ────────────────────────────── */

function cable(
  id: string,
  a: [string, string],
  b: [string, string],
): Cable {
  return {
    id,
    type: 'cat6',
    lengthM: 5,
    a: { deviceId: a[0], portId: a[1] },
    b: { deviceId: b[0], portId: b[1] },
  };
}

/**
 * 一台交换机 + 三台终端：
 *  · A、B 有静态地址，但 B 所连的交换机端口属于 **VLAN 2** → B 发出的帧 VLAN 不匹配；
 *  · C 既没有地址也没有 DHCP 配置 → 作为源时「无可用地址」，作为目标时目标地址缺失。
 */
function buildFixture() {
  const sw = instantiate('switch-8-1g', 'dev-sw', '交换机', 0, 0);
  sw.l3.interfaces = [{ id: 'l3-sw', portId: 'port-ge2', ip: '192.168.1.2', prefix: 24 }];
  sw.ports.find((port) => port.id === 'port-ge3')!.vlan = 2;

  const pcA = instantiate('pc-desktop', 'dev-pc-a', '终端 A', 0, 0);
  pcA.client = { mode: 'static', ip: '192.168.1.10', prefix: 24, gateway: '192.168.1.2', dns: [] };

  const pcB = instantiate('pc-desktop', 'dev-pc-b', '终端 B', 0, 0);
  pcB.client = { mode: 'static', ip: '192.168.1.11', prefix: 24, gateway: '192.168.1.2', dns: [] };

  const pcC = instantiate('pc-desktop', 'dev-pc-c', '终端 C', 0, 0);
  // 模板默认是 DHCP 客户端；这里连 DHCP 配置都没有，作为源时直接判「无可用地址」
  pcC.client = undefined;

  const scenario: Scenario = {
    schemaVersion: SCHEMA_VERSION,
    id: 'matrix-fixture',
    name: '批量矩阵测试拓扑',
    devices: [sw, pcA, pcB, pcC],
    cables: [
      cable('c1', ['dev-sw', 'port-ge2'], ['dev-pc-a', 'port-ge1']),
      cable('c2', ['dev-sw', 'port-ge3'], ['dev-pc-b', 'port-ge1']),
      cable('c3', ['dev-sw', 'port-ge4'], ['dev-pc-c', 'port-ge1']),
    ],
    updatedAt: '2026-09-17T00:00:00.000Z',
  };

  return buildWorld(scenario);
}

function expectMatrix(outcome: BatchMatrixOutcome): BatchMatrix {
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) throw new Error('期望矩阵，实际被拒绝');
  return outcome.matrix;
}

const ids = (values: { id: string }[]) => values.map((value) => value.id);

/* ────────────────────────────── 用例 ────────────────────────────── */

describe('批量可达性矩阵（FR-21）', () => {
  it('全部可达：每个单元格都是 OK，计数与单元格数一致', () => {
    const world = buildFixture();
    const matrix = expectMatrix(
      batchReachability(world, ['dev-pc-a', 'dev-sw'], ['dev-pc-a', 'dev-sw']),
    );

    expect(matrix.cells).toHaveLength(4);
    expect(matrix.okCount).toBe(4);
    expect(matrix.failCount).toBe(0);
    expect(matrix.cells.every((cell) => cell.ok && cell.reason === 'OK')).toBe(true);
    expect(matrix.failuresByReason).toEqual([]);
    // 每个单元格都带完整证据链（与 ping 同构）
    expect(matrix.cells[0]!.result.kind).toBe('ping');
    expect(matrix.cells[0]!.result.steps.length).toBeGreaterThan(0);
  });

  it('部分失败：原因码来自该对证据链的首条 error', () => {
    const world = buildFixture();
    const matrix = expectMatrix(
      batchReachability(world, ['dev-pc-a', 'dev-pc-b', 'dev-pc-c'], [
        'dev-pc-a',
        'dev-pc-b',
        'dev-pc-c',
      ]),
    );

    expect(matrix.cells).toHaveLength(9);
    expect(matrix.okCount).toBe(2); // A→A、B→B 都是本机地址
    expect(matrix.failCount).toBe(7);

    const byPair = new Map(matrix.cells.map((cell) => [`${cell.srcId}->${cell.dstId}`, cell]));
    expect(byPair.get('dev-pc-a->dev-pc-a')!.reason).toBe('OK');
    expect(byPair.get('dev-pc-b->dev-pc-b')!.reason).toBe('OK');
    // A 在 VLAN 1 广播域里找不到 B（B 的交换机端口在 VLAN 2）
    expect(byPair.get('dev-pc-a->dev-pc-b')!.reason).toBe('ARP_FAILED');
    // B 的出口是 VLAN 1，对端交换机端口是 VLAN 2 → 二层不匹配
    expect(byPair.get('dev-pc-b->dev-pc-a')!.reason).toBe('VLAN_MISMATCH');
    // C 没有地址：作为源是 NO_SOURCE_ADDRESS，作为目标被直接标成 DST_INVALID
    expect(byPair.get('dev-pc-c->dev-pc-a')!.reason).toBe('NO_SOURCE_ADDRESS');
    expect(byPair.get('dev-pc-a->dev-pc-c')!.reason).toBe('DST_INVALID');
    const cToC = byPair.get('dev-pc-c->dev-pc-c')!;
    expect(cToC.reason).toBe('DST_INVALID');
    expect(cToC.result.steps[0]!.detail).toContain('没有可用地址');

    // 失败单元格的首条 error 就是 reason，UI 可直接用它做聚合
    for (const cell of matrix.cells.filter((item) => !item.ok)) {
      expect(cell.result.steps.find((step) => step.level === 'error')?.code).toBe(cell.reason);
    }
  });

  it('原因码聚合正确：数量降序、同数量按原因码升序', () => {
    const world = buildFixture();
    const matrix = expectMatrix(
      batchReachability(world, ['dev-pc-a', 'dev-pc-b', 'dev-pc-c'], [
        'dev-pc-a',
        'dev-pc-b',
        'dev-pc-c',
      ]),
    );

    expect(matrix.failuresByReason).toEqual([
      { reason: 'DST_INVALID', count: 3 },
      { reason: 'NO_SOURCE_ADDRESS', count: 2 },
      // 数量相同（1）时按原因码码点序升序：ARP_FAILED < VLAN_MISMATCH
      { reason: 'ARP_FAILED', count: 1 },
      { reason: 'VLAN_MISMATCH', count: 1 },
    ]);
    expect(matrix.failuresByReason.reduce((sum, group) => sum + group.count, 0)).toBe(
      matrix.failCount,
    );
  });

  it('确定性：同一输入两次运行结果 deepEqual（含 JSON 字节序）', () => {
    const world = buildFixture();
    const sources = ['dev-pc-c', 'dev-pc-a', 'dev-pc-b'];
    const targets = ['dev-pc-b', 'dev-pc-a', 'dev-pc-c'];

    const first = batchReachability(world, sources, targets);
    const second = batchReachability(world, sources, targets);

    expect(first).toEqual(second);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it('输出顺序按设备 id 字典序，输入重复 id 会被去重', () => {
    const world = buildFixture();
    const matrix = expectMatrix(
      batchReachability(
        world,
        ['dev-pc-c', 'dev-pc-a', 'dev-pc-a', 'dev-pc-b'],
        ['dev-pc-b', 'dev-pc-a', 'dev-pc-b'],
      ),
    );

    expect(ids(matrix.sources)).toEqual(['dev-pc-a', 'dev-pc-b', 'dev-pc-c']);
    expect(ids(matrix.targets)).toEqual(['dev-pc-a', 'dev-pc-b']);
    expect(matrix.cells.map((cell) => `${cell.srcId}->${cell.dstId}`)).toEqual([
      'dev-pc-a->dev-pc-a',
      'dev-pc-a->dev-pc-b',
      'dev-pc-b->dev-pc-a',
      'dev-pc-b->dev-pc-b',
      'dev-pc-c->dev-pc-a',
      'dev-pc-c->dev-pc-b',
    ]);
  });

  it('超过 2500 对时拒绝，并报告实际对数与上限', () => {
    const world = buildFixture();
    const sources = Array.from({ length: 51 }, (_, index) => `src-${index}`);
    const targets = Array.from({ length: 50 }, (_, index) => `dst-${index}`);

    const outcome = batchReachability(world, sources, targets);

    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error('超限输入不应返回矩阵');
    expect(outcome.code).toBe('TOO_MANY_PAIRS');
    expect(outcome.pairCount).toBe(2550);
    expect(outcome.maxPairs).toBe(MAX_BATCH_PAIRS);
  });

  it('恰好 2500 对（上限）允许通过', () => {
    const world = buildFixture();
    const sources = Array.from({ length: 50 }, (_, index) => `src-${index}`);
    const targets = Array.from({ length: 50 }, (_, index) => `dst-${index}`);

    const matrix = expectMatrix(batchReachability(world, sources, targets));

    expect(matrix.cells).toHaveLength(MAX_BATCH_PAIRS);
    // 这些 id 都不存在：目标缺失会被明确标成 DST_INVALID，而不是静默跳过
    expect(matrix.cells.every((cell) => cell.reason === 'DST_INVALID')).toBe(true);
  });

  it('空输入合法：返回 0 对空矩阵', () => {
    const world = buildFixture();
    const empty = expectMatrix(batchReachability(world, [], []));
    expect(empty).toEqual({
      sources: [],
      targets: [],
      cells: [],
      okCount: 0,
      failCount: 0,
      failuresByReason: [],
    });

    const sourceOnly = expectMatrix(batchReachability(world, ['dev-pc-a'], []));
    expect(sourceOnly.sources).toHaveLength(1);
    expect(sourceOnly.targets).toEqual([]);
    expect(sourceOnly.cells).toEqual([]);
    expect(sourceOnly.failCount).toBe(0);
  });
});
