/**
 * 教学判分：示例题（FR-90）
 *
 * 三道题覆盖三种排障思路，都建立在**确定性推演**上：
 *  · 家庭断网：关掉 DHCP 后客户端拿不到地址；
 *  · VLAN 隔离：跨 VLAN 的两端不通，原因必须点名广播域；
 *  · 环路修复：环路场景修好之后，可达性恢复且环路归零。
 *
 * 每道题 = 一份场景构建函数 + 一组断言。断言用**原因码**而不是文案，
 * 所以题库不受文案改动影响（docs/07 的原则）。
 */

import type { Scenario } from '@toposmith/schema';
import type { ExamAssertion } from '@toposmith/anvil';
import { buildHomeScenario } from '../scenarios/home';
import { buildOfficeScenario } from '../scenarios/office';
import { buildLoopScenario } from '../scenarios/loop';

export interface ExamQuestion {
  /** 稳定 id（写进链接与测试） */
  key: string;
  title: string;
  /** 一句话说明这道题要验证什么 */
  prompt: string;
  /** 跑题用的场景（就是预置场景本身，不另造一份） */
  build: () => Scenario;
  assertions: ExamAssertion[];
}

export const EXAM_QUESTIONS: ExamQuestion[] = [
  {
    key: 'home-baseline',
    title: '家庭网络：开箱即通',
    prompt: '预置家庭场景里，台式机应当能 ping 通公网，且瓶颈是出口千兆。',
    build: buildHomeScenario,
    assertions: [
      { id: 'h1', label: '台式机 → 公网', kind: 'reachable', src: 'dev-pc', dst: 'dev-cloud' },
      { id: 'h2', label: '瓶颈 1 Gbps', kind: 'bottleneck', src: 'dev-pc', dst: 'dev-cloud', speedMbps: 1000 },
      { id: 'h3', label: '无二层环路', kind: 'loops', expect: 0 },
    ],
  },
  {
    key: 'office-vlan',
    title: '办公网：跨 VLAN 必须经路由',
    prompt: '办公 VLAN 的终端访问服务器 VLAN，应当可达；访客 VLAN 未打标的那条链路上要有告警。',
    build: buildOfficeScenario,
    assertions: [
      { id: 'o1', label: '办公终端 → 业务服务器', kind: 'reachable', src: 'dev-pc1', dst: 'dev-srv' },
      { id: 'o2', label: '无二层环路', kind: 'loops', expect: 0 },
    ],
  },
  {
    key: 'loop-detected',
    title: '环路：检测到而不是静默',
    prompt: '环路场景必须报出三处二层环路；服务器 VLAN 作为对照组不受影响。',
    build: buildLoopScenario,
    assertions: [
      { id: 'l1', label: '三处环路', kind: 'loops', expect: 3 },
    ],
  },
];
