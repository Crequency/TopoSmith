/**
 * 场景对比（FR-89）：改一条链路/一个配置，哪些结论会变
 *
 * 两个纯函数：
 *  1. `diffScenarios(before, after)` —— 结构化差异（设备 / 线缆，逐字段分类）；
 *  2. `compareReachability(before, after, srcIds, dstIds)` —— 同一批源-目标对在改动前后的
 *     可达性变化，直接回答"这次改动打破了什么、修好了什么"。
 *
 * 确定性：两边的 id 都按**码点序**排序（不用 localeCompare），字段分类顺序固定，
 * 同一输入两次调用结果逐字节一致 —— 与矩阵、诊断同一套纪律（docs/07 §7）。
 */

import type { Scenario, Cable, Device } from '@toposmith/schema';
import type { World } from './model';
import { ping } from './diag';
import type { ReasonCode } from './diag/reasons';

/* ────────────────────────────── 差异 ────────────────────────────── */

/** 设备上"变了"的字段类别；位置单列，因为它不影响任何推演结论 */
export type DeviceField =
  | 'name'
  | 'position'
  | 'ports'
  | 'l3'
  | 'services'
  | 'wireless'
  | 'placement';

/** 线缆上"变了"的字段类别；display 指 labelRatio 这类纯展示字段 */
export type CableField = 'endpoints' | 'type' | 'length' | 'bonded' | 'display';

export interface DeviceDiff {
  id: string;
  name: string;
  kind: 'added' | 'removed' | 'changed';
  fields: DeviceField[];
}

export interface CableDiff {
  id: string;
  kind: 'added' | 'removed' | 'changed';
  fields: CableField[];
}

export interface ScenarioDiff {
  devices: DeviceDiff[];
  cables: CableDiff[];
  counts: {
    devicesAdded: number;
    devicesRemoved: number;
    devicesChanged: number;
    cablesAdded: number;
    cablesRemoved: number;
    cablesChanged: number;
  };
}

function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 稳定的字段序列化：对象键排序，避免键顺序影响比较 */
function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => compareId(a, b));
  return '{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + stable(v)).join(',') + '}';
}

function deviceFields(before: Device, after: Device): DeviceField[] {
  const fields: DeviceField[] = [];
  if (before.name !== after.name) fields.push('name');
  if (before.x !== after.x || before.y !== after.y) fields.push('position');
  if (stable(before.ports) !== stable(after.ports)) fields.push('ports');
  if (stable(before.l3) !== stable(after.l3)) fields.push('l3');
  if (stable(before.services) !== stable(after.services)) fields.push('services');
  if (stable(before.wireless) !== stable(after.wireless)) fields.push('wireless');
  if (
    stable({ rack: before.rack, mount: before.mount, cardWidth: before.cardWidth }) !==
    stable({ rack: after.rack, mount: after.mount, cardWidth: after.cardWidth })
  ) {
    fields.push('placement');
  }
  return fields;
}

function cableFields(before: Cable, after: Cable): CableField[] {
  const fields: CableField[] = [];
  if (stable([before.a, before.b]) !== stable([after.a, after.b])) fields.push('endpoints');
  if (before.type !== after.type) fields.push('type');
  if (before.lengthM !== after.lengthM) fields.push('length');
  if (Boolean(before.bonded) !== Boolean(after.bonded)) fields.push('bonded');
  if (stable(before.labelRatio) !== stable(after.labelRatio)) fields.push('display');
  return fields;
}

function indexById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

/** 两个场景的结构化差异；顺序按 id 码点序（设备与线缆各自排序） */
export function diffScenarios(before: Scenario, after: Scenario): ScenarioDiff {
  const beforeDevices = indexById(before.devices);
  const afterDevices = indexById(after.devices);
  const beforeCables = indexById(before.cables);
  const afterCables = indexById(after.cables);

  const devices: DeviceDiff[] = [];
  const deviceIds = [...new Set([...beforeDevices.keys(), ...afterDevices.keys()])].sort(compareId);
  for (const id of deviceIds) {
    const a = beforeDevices.get(id);
    const b = afterDevices.get(id);
    if (a && !b) {
      devices.push({ id, name: a.name, kind: 'removed', fields: [] });
      continue;
    }
    if (!a && b) {
      devices.push({ id, name: b.name, kind: 'added', fields: [] });
      continue;
    }
    if (!a || !b) continue;
    const fields = deviceFields(a, b);
    if (fields.length > 0) devices.push({ id, name: b.name, kind: 'changed', fields });
  }

  const cables: CableDiff[] = [];
  const cableIds = [...new Set([...beforeCables.keys(), ...afterCables.keys()])].sort(compareId);
  for (const id of cableIds) {
    const a = beforeCables.get(id);
    const b = afterCables.get(id);
    if (a && !b) {
      cables.push({ id, kind: 'removed', fields: [] });
      continue;
    }
    if (!a && b) {
      cables.push({ id, kind: 'added', fields: [] });
      continue;
    }
    if (!a || !b) continue;
    const fields = cableFields(a, b);
    if (fields.length > 0) cables.push({ id, kind: 'changed', fields });
  }

  const count = (kind: DeviceDiff['kind']) => devices.filter((d) => d.kind === kind).length;
  const cableCount = (kind: CableDiff['kind']) => cables.filter((c) => c.kind === kind).length;

  return {
    devices,
    cables,
    counts: {
      devicesAdded: count('added'),
      devicesRemoved: count('removed'),
      devicesChanged: count('changed'),
      cablesAdded: cableCount('added'),
      cablesRemoved: cableCount('removed'),
      cablesChanged: cableCount('changed'),
    },
  };
}

/* ──────────────────────── 可达性影响（变更前后） ──────────────────────── */

export type ReachabilityTransition = 'broken' | 'restored' | 'still-ok' | 'still-fail';

export interface PairImpact {
  srcId: string;
  srcName: string;
  dstId: string;
  dstName: string;
  /** 改动前是否可达 */
  before: boolean;
  /** 改动后是否可达 */
  after: boolean;
  transition: ReachabilityTransition;
  /** 前后各自的原因码（可达时为 OK） */
  beforeReason: ReasonCode;
  afterReason: ReasonCode;
  /** 结论没变但原因变了（例如仍是不可达，但从 ARP_FAILED 变成了 NO_ROUTE） */
  reasonChanged: boolean;
}

export interface ReachabilityImpact {
  pairs: PairImpact[];
  counts: {
    broken: number;
    restored: number;
    stillOk: number;
    stillFail: number;
    /** 结论没变、但原因码变了 */
    reasonChanged: number;
  };
}

function compareIdPair(a: { srcId: string; dstId: string }, b: { srcId: string; dstId: string }): number {
  return compareId(a.srcId, b.srcId) || compareId(a.dstId, b.dstId);
}

const MAX_IMPACT_PAIRS = 2500;

export type ReachabilityImpactOutcome =
  | { ok: true; impact: ReachabilityImpact }
  | { ok: false; code: 'TOO_MANY_PAIRS'; pairCount: number; maxPairs: number };

function targetIp(world: World, deviceId: string): string | null {
  return world.addresses.get(deviceId)?.[0]?.ip ?? null;
}

/**
 * 同一批源-目标对在改动前后的可达性对比。
 *
 * 只跑**两边都存在**的源与目标：改动中被删掉的设备没有"前后的同一对"可比，
 * 它们出现在 `diffScenarios` 里，不在这里假装成一次可达性变化。
 */
export function compareReachability(
  before: World,
  after: World,
  sourceIds: readonly string[],
  targetIds: readonly string[],
): ReachabilityImpactOutcome {
  const srcIds = [...new Set(sourceIds)].sort(compareId);
  const dstIds = [...new Set(targetIds)].sort(compareId);
  const pairCount = srcIds.length * dstIds.length;
  if (pairCount > MAX_IMPACT_PAIRS) {
    return { ok: false, code: 'TOO_MANY_PAIRS', pairCount, maxPairs: MAX_IMPACT_PAIRS };
  }

  const pairs: PairImpact[] = [];
  for (const srcId of srcIds) {
    const beforeSrc = before.devices.get(srcId);
    const afterSrc = after.devices.get(srcId);
    if (!beforeSrc || !afterSrc) continue;
    for (const dstId of dstIds) {
      const beforeDst = before.devices.get(dstId);
      const afterDst = after.devices.get(dstId);
      const beforeIp = targetIp(before, dstId);
      const afterIp = targetIp(after, dstId);
      // 目标在任一侧不存在 / 没有地址时，"同一对"无从谈起
      if (!beforeDst || !afterDst || beforeIp === null || afterIp === null) continue;

      const beforeResult = ping(before, srcId, beforeIp);
      const afterResult = ping(after, srcId, afterIp);
      const beforeReason = firstErrorCode(beforeResult.ok, beforeResult);
      const afterReason = firstErrorCode(afterResult.ok, afterResult);

      const transition: ReachabilityTransition =
        beforeResult.ok === afterResult.ok
          ? beforeResult.ok
            ? 'still-ok'
            : 'still-fail'
          : beforeResult.ok
            ? 'broken'
            : 'restored';

      pairs.push({
        srcId,
        srcName: afterSrc.name,
        dstId,
        dstName: afterDst.name,
        before: beforeResult.ok,
        after: afterResult.ok,
        transition,
        beforeReason,
        afterReason,
        reasonChanged: beforeResult.ok === afterResult.ok && beforeReason !== afterReason,
      });
    }
  }

  pairs.sort(compareIdPair);
  const count = (t: ReachabilityTransition) => pairs.filter((p) => p.transition === t).length;

  return {
    ok: true,
    impact: {
      pairs,
      counts: {
        broken: count('broken'),
        restored: count('restored'),
        stillOk: count('still-ok'),
        stillFail: count('still-fail'),
        reasonChanged: pairs.filter((p) => p.reasonChanged).length,
      },
    },
  };
}

function firstErrorCode(ok: boolean, result: { steps: { level: string; code: ReasonCode }[] }): ReasonCode {
  if (ok) return 'OK';
  return result.steps.find((step) => step.level === 'error')?.code ?? 'NO_ROUTE';
}
