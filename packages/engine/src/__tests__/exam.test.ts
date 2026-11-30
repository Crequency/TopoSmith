import { describe, expect, it } from 'vitest';
import { instantiate } from '@toposmith/catalog';
import { SCHEMA_VERSION, type Cable, type Scenario } from '@toposmith/schema';
import { buildWorld } from '../model';
import { runExam } from '../exam';
import type { ReasonCode } from '../diag/reasons';

/* 夹具：两台主机 + 一台交换机；拔掉 sw–pc2 那条线即"不通"。 */
function cable(id: string, a: [string, string], b: [string, string]): Cable {
  return { id, type: 'cat6', lengthM: 5, a: { deviceId: a[0], portId: a[1] }, b: { deviceId: b[0], portId: b[1] } };
}

function topo(connected: boolean): Scenario {
  const sw = instantiate('switch-8-1g', 'sw', '交换机', 0, 0);
  const pc1 = instantiate('pc-desktop', 'pc1', '主机 1', 0, 0);
  const pc2 = instantiate('pc-desktop', 'pc2', '主机 2', 300, 0);
  pc1.client = { mode: 'static', ip: '10.0.0.1', prefix: 24, dns: [] };
  pc2.client = { mode: 'static', ip: '10.0.0.2', prefix: 24, dns: [] };
  return {
    schemaVersion: SCHEMA_VERSION,
    id: 'exam-fixture',
    name: '判分夹具',
    devices: [sw, pc1, pc2],
    cables: [
      cable('c1', ['pc1', 'port-ge1'], ['sw', 'port-ge1']),
      ...(connected ? [cable('c2', ['sw', 'port-ge2'], ['pc2', 'port-ge1'])] : []),
    ],
    updatedAt: '2026-11-30T00:00:00.000Z',
  };
}

describe('runExam', () => {
  it('reachable 断言在连通时通过、断开时失败并给出原因码', () => {
    const ok = runExam(buildWorld(topo(true)), [
      { id: 'a', label: 'pc1 → pc2', kind: 'reachable', src: 'pc1', dst: 'pc2' },
    ]);
    expect(ok.passed).toBe(1);
    expect(ok.failed).toBe(0);
    expect(ok.results[0]?.actual).toBe('可达');

    const bad = runExam(buildWorld(topo(false)), [
      { id: 'a', label: 'pc1 → pc2', kind: 'reachable', src: 'pc1', dst: 'pc2' },
    ]);
    expect(bad.failed).toBe(1);
    expect(bad.results[0]?.actual).toContain('不可达');
    expect(bad.results[0]?.evidence).not.toBeNull();
  });

  it('unreachable 断言可以要求具体原因码', () => {
    const world = buildWorld(topo(false));

    // 先探一次，拿到真实的原因码（不在测试里写死一个可能变的值）
    const probe = runExam(world, [
      { id: 'probe', label: 'p', kind: 'unreachable', src: 'pc1', dst: 'pc2' },
    ]);
    const actual = probe.results[0]?.actual ?? '';
    const reason = /（([A-Z_]+)）/.exec(actual)?.[1] as ReasonCode | undefined;
    expect(reason).toBeDefined();

    // 原因码对得上 → 通过
    const hit = runExam(world, [
      { id: 'a', label: '应当不通', kind: 'unreachable', src: 'pc1', dst: 'pc2', reason },
    ]);
    expect(hit.passed).toBe(1);

    // 换一个不同的原因码 → 失败
    const miss = runExam(world, [
      {
        id: 'a',
        label: '应当因 X 不通',
        kind: 'unreachable',
        src: 'pc1',
        dst: 'pc2',
        reason: reason === 'NO_ROUTE' ? 'VLAN_MISMATCH' : 'NO_ROUTE',
      },
    ]);
    expect(miss.failed).toBe(1);
  });

  it('unreachable 断言在应通时失败', () => {
    const outcome = runExam(buildWorld(topo(true)), [
      { id: 'a', label: '应当不通', kind: 'unreachable', src: 'pc1', dst: 'pc2' },
    ]);
    expect(outcome.failed).toBe(1);
    expect(outcome.results[0]?.actual).toContain('可达');
  });

  it('bottleneck 断言比对瓶颈速率', () => {
    const world = buildWorld(topo(true));
    const pass = runExam(world, [
      { id: 'b', label: '千兆瓶颈', kind: 'bottleneck', src: 'pc1', dst: 'pc2', speedMbps: 1000 },
    ]);
    expect(pass.passed).toBe(1);
    const fail = runExam(world, [
      { id: 'b', label: '万兆瓶颈（不成立）', kind: 'bottleneck', src: 'pc1', dst: 'pc2', speedMbps: 10000 },
    ]);
    expect(fail.failed).toBe(1);
  });

  it('dns 断言支持"必须解析失败"', () => {
    const world = buildWorld(topo(true));
    const outcome = runExam(world, [
      { id: 'd', label: '不存在的域名', kind: 'dns', src: 'pc1', name: 'nope.example', expectNxdomain: true },
    ]);
    // 没有 DNS 服务器时也是失败 —— 断言只关心"没解析出答案"
    expect(outcome.results[0]?.pass).toBe(true);
  });

  it('loops 断言统计二层环路数量', () => {
    const world = buildWorld(topo(true));
    const outcome = runExam(world, [{ id: 'l', label: '无环', kind: 'loops', expect: 0 }]);
    expect(outcome.passed).toBe(1);
    const wantLoop = runExam(world, [{ id: 'l', label: '应当有一处环', kind: 'loops', expect: 1 }]);
    expect(wantLoop.failed).toBe(1);
  });

  it('目标设备不存在时给出可读失败而不是抛异常', () => {
    const outcome = runExam(buildWorld(topo(true)), [
      { id: 'x', label: '目标不存在', kind: 'reachable', src: 'pc1', dst: 'nope' },
    ]);
    expect(outcome.failed).toBe(1);
    expect(outcome.results[0]?.actual).toContain('没有可用地址');
  });

  it('空断言集合是合法的（0 条全部通过）', () => {
    const outcome = runExam(buildWorld(topo(true)), []);
    expect(outcome).toEqual({ results: [], passed: 0, failed: 0 });
  });

  it('确定性：两次运行结果 deepEqual', () => {
    const world = buildWorld(topo(true));
    const assertions = [
      { id: 'a', label: 'a', kind: 'reachable' as const, src: 'pc1', dst: 'pc2' },
      { id: 'b', label: 'b', kind: 'loops' as const, expect: 0 },
    ];
    expect(runExam(world, assertions)).toEqual(runExam(world, assertions));
  });
});
