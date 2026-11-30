import { describe, expect, it } from 'vitest';
import { instantiate } from '@toposmith/catalog';
import { SCHEMA_VERSION, type Cable, type Scenario } from '@toposmith/schema';
import { buildWorld } from '../model';
import { compareReachability, diffScenarios } from '../diff';

/* 夹具沿用 engine.test.ts 的思路：用目录模板 instantiate，避免手写的设备缺字段 */

function cable(id: string, type: Cable['type'], lengthM: number, a: [string, string], b: [string, string]): Cable {
  return { id, type, lengthM, a: { deviceId: a[0], portId: a[1] }, b: { deviceId: b[0], portId: b[1] } };
}

/**
 * 两台主机 + 一台交换机的扁平二层网络。
 * 拔掉 sw–pc2 那条线，pc1 → pc2 就由通变不通。
 */
function flatTopo(withSecondCable: boolean): Scenario {
  const sw = instantiate('switch-8-1g', 'sw', '交换机', 0, 0);
  const pc1 = instantiate('pc-desktop', 'pc1', '主机 1', 0, 0);
  const pc2 = instantiate('pc-desktop', 'pc2', '主机 2', 300, 0);
  pc1.client = { mode: 'static', ip: '10.0.0.1', prefix: 24, dns: [] };
  pc2.client = { mode: 'static', ip: '10.0.0.2', prefix: 24, dns: [] };
  const cables: Cable[] = [
    cable('c1', 'cat6', 5, ['pc1', 'port-ge1'], ['sw', 'port-ge1']),
    ...(withSecondCable ? [cable('c2', 'cat6', 5, ['sw', 'port-ge2'], ['pc2', 'port-ge1'])] : []),
  ];
  return {
    schemaVersion: SCHEMA_VERSION,
    id: 'diff-flat',
    name: '扁平二层',
    devices: [sw, pc1, pc2],
    cables,
    updatedAt: '2026-11-30T00:00:00.000Z',
  };
}

describe('diffScenarios', () => {
  it('同一场景没有差异', () => {
    const s = flatTopo(true);
    const diff = diffScenarios(s, s);
    expect(diff.devices).toHaveLength(0);
    expect(diff.cables).toHaveLength(0);
    expect(diff.counts).toEqual({
      devicesAdded: 0,
      devicesRemoved: 0,
      devicesChanged: 0,
      cablesAdded: 0,
      cablesRemoved: 0,
      cablesChanged: 0,
    });
  });

  it('识别线缆删除，并按 id 码点序排序', () => {
    const diff = diffScenarios(flatTopo(true), flatTopo(false));
    expect(diff.cables.map((c) => [c.id, c.kind])).toEqual([['c2', 'removed']]);
    expect(diff.counts.cablesRemoved).toBe(1);
  });

  it('把"位置"与"配置"分开：只挪位置只报 position', () => {
    const before = flatTopo(true);
    const after = flatTopo(true);
    after.devices[1]!.x += 100;
    const diff = diffScenarios(before, after);
    expect(diff.devices).toHaveLength(1);
    expect(diff.devices[0]?.fields).toEqual(['position']);
  });

  it('识别配置字段变更（name / ports / services / l3 / wireless）', () => {
    const before = flatTopo(true);
    const after = flatTopo(true);
    after.devices[0]!.name = '核心交换机';
    after.devices[0]!.ports[0]!.speedMbps = 2500;
    after.devices[0]!.services.dhcp = {
      enabled: true,
      poolStart: '10.0.0.100',
      poolEnd: '10.0.0.120',
      gateway: '10.0.0.1',
      dns: [],
    };
    const diff = diffScenarios(before, after);
    expect(diff.devices[0]?.fields).toEqual(['name', 'ports', 'services']);
  });

  it('识别线缆的 type / length / bonded / display', () => {
    const before = flatTopo(true);
    const after = flatTopo(true);
    after.cables[1]!.type = 'cat5e';
    after.cables[1]!.lengthM = 50;
    after.cables[1]!.bonded = true;
    after.cables[1]!.labelRatio = 0.3;
    const diff = diffScenarios(before, after);
    expect(diff.cables[0]?.fields).toEqual(['type', 'length', 'bonded', 'display']);
  });

  it('确定性：同一对输入两次调用结果 deepEqual', () => {
    const a = diffScenarios(flatTopo(true), flatTopo(false));
    const b = diffScenarios(flatTopo(true), flatTopo(false));
    expect(a).toEqual(b);
  });
});

describe('compareReachability', () => {
  it('由通变不通 → broken，原因是改后的首错', () => {
    const outcome = compareReachability(
      buildWorld(flatTopo(true)),
      buildWorld(flatTopo(false)),
      ['pc1'],
      ['pc2'],
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.impact.counts.broken).toBe(1);
    const pair = outcome.impact.pairs[0];
    expect(pair?.before).toBe(true);
    expect(pair?.after).toBe(false);
    expect(pair?.transition).toBe('broken');
    expect(pair?.beforeReason).toBe('OK');
    expect(pair?.afterReason).not.toBe('OK');
  });

  it('由不通变通 → restored', () => {
    const outcome = compareReachability(
      buildWorld(flatTopo(false)),
      buildWorld(flatTopo(true)),
      ['pc1'],
      ['pc2'],
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.impact.counts.restored).toBe(1);
    expect(outcome.impact.pairs[0]?.transition).toBe('restored');
  });

  it('结论不变时是 still-ok / still-fail，且 reasonChanged 为 false', () => {
    const world = buildWorld(flatTopo(true));
    const outcome = compareReachability(world, world, ['pc1'], ['pc2']);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.impact.counts.stillOk).toBe(1);
    expect(outcome.impact.pairs[0]?.reasonChanged).toBe(false);
  });

  it('超过上限时拒绝，不做部分对比', () => {
    const world = buildWorld(flatTopo(true));
    const many = Array.from({ length: 60 }, (_, i) => 'dev-' + i);
    const outcome = compareReachability(world, world, many, many);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe('TOO_MANY_PAIRS');
    expect(outcome.pairCount).toBe(3600);
  });

  it('空输入返回空结果（合法，不是错误）', () => {
    const world = buildWorld(flatTopo(true));
    const outcome = compareReachability(world, world, [], []);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.impact.pairs).toHaveLength(0);
  });

  it('确定性：两次调用 deepEqual', () => {
    const before = buildWorld(flatTopo(true));
    const after = buildWorld(flatTopo(false));
    const a = compareReachability(before, after, ['pc1'], ['pc2']);
    const b = compareReachability(before, after, ['pc1'], ['pc2']);
    expect(a).toEqual(b);
  });
});
