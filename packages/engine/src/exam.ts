/**
 * 教学判分（FR-90）：把"这道题应该得到什么结论"写成可执行的断言
 *
 * 这个项目最硬的资产是**确定性**：同一拓扑永远得到同一条证据链。
 * 于是"判分"不需要模型、不需要模糊比较 —— 把期望的结论写成断言，
 * 跑一遍引擎，逐条比对原因码 / 速率 / 解析结果即可。
 *
 * 本模块只有纯函数：吃 World 与断言，吐每条的通过与否 + 证据链。
 * 文案留给 UI；题目本身（场景 + 断言）由题库提供。
 */

import type { World } from './model';
import { bandwidth, dnsPath, ping } from './diag';
import type { DiagResult } from './diag';
import type { ReasonCode } from './diag/reasons';
import { scanL2Loops } from './l2/loop';

export type ExamAssertion =
  /** 这些设备之间必须通 */
  | { id: string; label: string; kind: 'reachable'; src: string; dst: string }
  /** 必须不通，且首错是这个原因码（不给 reason 则只要求不通） */
  | {
      id: string;
      label: string;
      kind: 'unreachable';
      src: string;
      dst: string;
      reason?: ReasonCode;
    }
  /** 瓶颈速率必须等于这个值（Mbps） */
  | {
      id: string;
      label: string;
      kind: 'bottleneck';
      src: string;
      dst: string;
      speedMbps: number;
    }
  /** 域名解析必须得到这个 IP；expectNxdomain 为真时要求解析失败 */
  | {
      id: string;
      label: string;
      kind: 'dns';
      src: string;
      name: string;
      ip?: string;
      expectNxdomain?: boolean;
    }
  /** 拓扑里不能有指定的二层环路（side 为 'none' 时要求零环路） */
  | { id: string; label: string; kind: 'loops'; expect: number };

export interface ExamResult {
  id: string;
  label: string;
  pass: boolean;
  /** 人类可读的实际结论（失败时直接说明差在哪） */
  actual: string;
  /** 期望的结论（回显断言，便于在 UI 上对照） */
  expected: string;
  /** 该条的完整证据链；loops 类没有 */
  evidence: DiagResult | null;
}

export interface ExamOutcome {
  results: ExamResult[];
  passed: number;
  failed: number;
}

/** 目标设备 id → 它的主地址；没有地址时返回 null */
function addressOf(world: World, deviceId: string): string | null {
  return world.addresses.get(deviceId)?.[0]?.ip ?? null;
}

function firstErrorCode(result: DiagResult): ReasonCode {
  return result.steps.find((step) => step.level === 'error')?.code ?? 'NO_ROUTE';
}

/**
 * 跑一份判分。
 *
 * 每条断言独立求值：某一条因为设备被删 / 没有地址而无法判定时，
 * 结果是 fail 并说明原因，而不是让整份判分抛异常。
 */
export function runExam(world: World, assertions: readonly ExamAssertion[]): ExamOutcome {
  const results: ExamResult[] = assertions.map((assertion) => {
    switch (assertion.kind) {
      case 'reachable': {
        const ip = addressOf(world, assertion.dst);
        if (ip === null) {
          return {
            id: assertion.id,
            label: assertion.label,
            pass: false,
            expected: '可达',
            actual: `目标 ${assertion.dst} 没有可用地址`,
            evidence: null,
          };
        }
        const result = ping(world, assertion.src, ip);
        return {
          id: assertion.id,
          label: assertion.label,
          pass: result.ok,
          expected: '可达',
          actual: result.ok ? '可达' : `不可达（${firstErrorCode(result)}）`,
          evidence: result,
        };
      }

      case 'unreachable': {
        const ip = addressOf(world, assertion.dst);
        if (ip === null) {
          // 目标没有地址本身就是"不通"的一种，但要与"配了地址仍不通"区分开
          return {
            id: assertion.id,
            label: assertion.label,
            pass: assertion.reason === undefined || assertion.reason === 'NO_SOURCE_ADDRESS',
            expected: assertion.reason ?? '不可达',
            actual: `目标 ${assertion.dst} 没有可用地址`,
            evidence: null,
          };
        }
        const result = ping(world, assertion.src, ip);
        const reason = result.ok ? null : firstErrorCode(result);
        const pass =
          !result.ok && (assertion.reason === undefined || reason === assertion.reason);
        return {
          id: assertion.id,
          label: assertion.label,
          pass,
          expected: assertion.reason ?? '不可达',
          actual: result.ok ? '可达（不该通）' : `不可达（${reason}）`,
          evidence: result,
        };
      }

      case 'bottleneck': {
        const ip = addressOf(world, assertion.dst);
        if (ip === null) {
          return {
            id: assertion.id,
            label: assertion.label,
            pass: false,
            expected: `${assertion.speedMbps} Mbps`,
            actual: `目标 ${assertion.dst} 没有可用地址`,
            evidence: null,
          };
        }
        const result = bandwidth(world, assertion.src, ip);
        const speed = result.metrics?.bottleneckMbps ?? null;
        return {
          id: assertion.id,
          label: assertion.label,
          pass: speed === assertion.speedMbps,
          expected: `${assertion.speedMbps} Mbps`,
          actual: speed === null ? '推演失败，无瓶颈数据' : `${speed} Mbps`,
          evidence: result,
        };
      }

      case 'dns': {
        const result = dnsPath(world, assertion.src, assertion.name);
        const answer = result.answer?.ip ?? null;
        const pass = assertion.expectNxdomain
          ? !result.ok
          : result.ok && answer === assertion.ip;
        return {
          id: assertion.id,
          label: assertion.label,
          pass,
          expected: assertion.expectNxdomain ? 'NXDOMAIN' : (assertion.ip ?? '（未指定）'),
          actual: result.ok ? `解析到 ${answer ?? '（空）'}` : '解析失败',
          evidence: result,
        };
      }

      case 'loops': {
        const scan = scanL2Loops(world);
        return {
          id: assertion.id,
          label: assertion.label,
          pass: scan.loops.length === assertion.expect,
          expected: `${assertion.expect} 处二层环路`,
          actual: `${scan.loops.length} 处二层环路`,
          evidence: null,
        };
      }

      default: {
        const exhaustive: never = assertion;
        throw new Error('未知断言类型：' + JSON.stringify(exhaustive));
      }
    }
  });

  const passed = results.filter((result) => result.pass).length;
  return { results, passed, failed: results.length - passed };
}
