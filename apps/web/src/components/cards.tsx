/**
 * 页面内容登记表（FR-70）
 *
 * 页面可以在左右侧栏之间搬家，所以"某张页面渲染什么"**只能有一份定义**。
 * 之前左右侧栏各写一个 renderCard，结果是把「节点树」拖到右侧栏时，
 * 右侧栏的 renderCard 不认识这个 id，落到了它的 else 分支上 —— 于是节点树的位置
 * 渲染出了「连通性诊断」的内容（端到端脚本当时只断言了顺序、没断言内容，没抓到）。
 * 教训：**按 id 分发的地方，未知 id 必须显式处理**。
 */

import { lazy, Suspense, type ReactNode } from 'react';
import { Inspector } from './Inspector';
import { NodeTree } from './NodeTree';
import { Palette } from './Palette';
import { Recent } from './Recent';

/*
 * 空间模式把首屏预算顶到 600 kB 线附近：Diff / Exam 两个非首屏页签改为按需加载，
 * 把首屏 JS 拉回预算内（与设置页 / 3D 空间同一策略）。
 */
const BatchMatrix = lazy(() =>
  import('./BatchMatrix').then((m) => ({ default: m.BatchMatrix })),
);
const Diagnostics = lazy(() =>
  import('./Diagnostics').then((m) => ({ default: m.Diagnostics })),
);
const ExamPanel = lazy(() => import('./ExamPanel').then((m) => ({ default: m.ExamPanel })));
const ScenarioDiff = lazy(() =>
  import('./ScenarioDiff').then((m) => ({ default: m.ScenarioDiff })),
);

function CardLoading({ label }: { label: string }): ReactNode {
  return (
    <p role="status" className="px-3 py-2 text-[11px] text-ink-500">
      正在加载{label}…
    </p>
  );
}

/** 页面内容：id → 组件；不认识的 id 明确报出一条提示，而不是"渲染成别的页面" */
export function renderSidebarCard(cardId: string): ReactNode {
  switch (cardId) {
    case 'palette':
      return <Palette />;
    case 'tree':
      return <NodeTree />;
    case 'recent':
      return <Recent />;
    case 'inspector':
      return (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Inspector />
        </div>
      );
    case 'diagnostics':
      return (
        <Suspense fallback={<CardLoading label="连通性诊断" />}>
          <Diagnostics />
        </Suspense>
      );
    case 'matrix':
      return (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <Suspense fallback={<CardLoading label="批量可达性" />}>
            <BatchMatrix />
          </Suspense>
        </div>
      );
    case 'diff':
      return (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<CardLoading label="场景对比" />}>
            <ScenarioDiff />
          </Suspense>
        </div>
      );
    case 'exam':
      return (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<CardLoading label="教学判分" />}>
            <ExamPanel />
          </Suspense>
        </div>
      );
    default:
      return <p className="px-3 py-2 text-[11px] text-ink-500">未知页面「{cardId}」。</p>;
  }
}

/** 页面标题的补充说明（侧栏页签条右侧那行小字；右栏当前页是检查器时显示） */
export function sidebarCardHint(cardId: string): string | undefined {
  switch (cardId) {
    case 'tree':
      return '双击定位';
    case 'recent':
      return '点击定位';
    case 'inspector':
      return '选中设备或线缆';
    case 'matrix':
      return '批量可达性';
    default:
      return undefined;
  }
}
