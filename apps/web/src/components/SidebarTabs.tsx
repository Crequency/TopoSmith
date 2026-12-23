/**
 * 侧栏页签（左右两侧共用；FR-43 / FR-70）
 *
 * 左右侧栏现在都是**页签**：一次只显示一个页面，点页签切换（WAI-ARIA tabs 惯例）。
 * 左侧是设备目录 / 节点树 / 最近；右侧是检查器 / 连通性诊断 / 矩阵 / 场景对比 / 教学判分，
 * 批量可达性矩阵已独立成右栏的「矩阵」页（不再嵌在诊断页内）。
 *
 * 页签同时也是**拖拽手柄**：
 *  · 在页签条内左右拖动 = 换位；
 *  · 拖到另一侧栏 = 把这一页搬过去（另一侧也是页签）；
 *  · 两侧的页面都能互相拖，搬过去之后**内容跟着页面走**（见 cards.tsx）。
 *
 * 落点判定与两侧共用 `sidebar-drop.ts`：页签条是横向的，按 X 轴算插入位。
 * 拖拽指示条用全局的 `draggingCard` / `cardDropTarget`，这样从一侧拖到另一侧时，
 * 目标侧也能画出插入位（不能只看本组件自己的局部状态）。
 */

import { useRef, type ReactNode } from 'react';
import { cardTitle, type SidebarSide } from '../lib/panels';
import { registerSidebar, resolveSidebarDrop } from './sidebar-drop';
import { useApp } from '../state/store';

/** 拖动启动阈值：小于它的位移算"点页签"（切页） */
const DRAG_THRESHOLD_PX = 4;

export interface SidebarTabsProps {
  side: SidebarSide;
  renderPage: (cardId: string) => ReactNode;
  /** 页签条右侧的小字提示（跟随当前页；例如检查器的"选中设备或线缆"） */
  tabHint?: (cardId: string) => string | undefined;
}

export function SidebarTabs({ side, renderPage, tabHint }: SidebarTabsProps) {
  const layout = useApp((s) => s.uiLayout);
  const draggingCard = useApp((s) => s.draggingCard);
  const dropTarget = useApp((s) => s.cardDropTarget);
  const beginCardDrag = useApp((s) => s.beginCardDrag);
  const setCardDropTarget = useApp((s) => s.setCardDropTarget);
  const endCardDrag = useApp((s) => s.endCardDrag);
  const moveCard = useApp((s) => s.moveCard);
  const setActiveTab = useApp((s) => s.setActiveTab);

  const rootRef = useRef<HTMLDivElement>(null);
  /**
   * 拖拽的现场状态放 ref：pointerup 那一刻要读到**最新**的落点，
   * 而事件闭包里的 state 可能是上一帧的。
   */
  const pending = useRef<{
    cardId: string;
    pointerX: number;
    pointerY: number;
    active: boolean;
    target: { side: SidebarSide; index: number } | null;
  } | null>(null);

  const tabs = side === 'left' ? layout.left : layout.right;
  const activeId = side === 'left' ? layout.activeLeft : layout.activeRight;
  const active = tabs.includes(activeId) ? activeId : tabs[0];
  const sideLabel = side === 'left' ? '左侧栏' : '右侧栏';
  const otherLabel = side === 'left' ? '右侧栏' : '左侧栏';

  /** 把焦点移到另一侧的某个页签（跨栏移动之后键盘用户不丢位置） */
  const focusTab = (targetSide: SidebarSide, cardId: string) => {
    if (typeof requestAnimationFrame !== 'function') return;
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(
          `[data-sidebar-stack="${targetSide}"] [data-drop-id="${cardId}"]`,
        )
        ?.focus();
    });
  };

  const onTabPointerDown = (cardId: string) => (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    pending.current = {
      cardId,
      pointerX: event.clientX,
      pointerY: event.clientY,
      active: false,
      target: null,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onTabPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = pending.current;
    if (!drag) return;
    if (!drag.active) {
      const moved =
        Math.abs(event.clientY - drag.pointerY) + Math.abs(event.clientX - drag.pointerX);
      if (moved < DRAG_THRESHOLD_PX) return;
      drag.active = true;
      beginCardDrag(drag.cardId, side);
    }
    drag.target = resolveSidebarDrop(drag.cardId, event.clientX, event.clientY);
    setCardDropTarget(drag.target);
  };

  const onTabPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = pending.current;
    pending.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    if (!drag) return;

    if (!drag.active) {
      // 没拖动 = 点页签 → 切页（并把焦点留给页签，键盘用户不丢位置）
      setActiveTab(drag.cardId);
      return;
    }

    const target = drag.target;
    if (!target) {
      endCardDrag();
      return;
    }
    const list = target.side === 'left' ? layout.left : layout.right;
    const without = list.filter((id) => id !== drag.cardId);
    const nextOrder = [
      ...without.slice(0, target.index),
      drag.cardId,
      ...without.slice(target.index),
    ];
    // 松手后顺序没变（含"原地放下"）就不写布局：不留无意义的历史与落盘噪音
    const unchanged = target.side === side && nextOrder.join('|') === list.join('|');
    if (unchanged) endCardDrag();
    else moveCard(drag.cardId, target.side, target.index);
  };

  const onTabPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    pending.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    endCardDrag();
  };

  /** 页签条的键盘：←/→ 切页，Alt+↑/↓ 换位，Alt+←/→ 搬到另一侧（两侧对称） */
  const onTabKeyDown = (cardId: string) => (event: React.KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.indexOf(cardId);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setActiveTab(cardId);
      return;
    }
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      const targetSide: SidebarSide = event.key === 'ArrowLeft' ? 'left' : 'right';
      if (targetSide === side) return;
      const targetList = targetSide === 'left' ? layout.left : layout.right;
      moveCard(cardId, targetSide, targetList.length);
      focusTab(targetSide, cardId);
      return;
    }
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      const next = event.key === 'ArrowUp' ? at - 1 : at + 1;
      if (next < 0 || next >= tabs.length) return;
      moveCard(cardId, side, next);
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = (at + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      if (next === at) return;
      setActiveTab(tabs[next]);
      const nextEl = rootRef.current?.querySelector<HTMLElement>(
        `[data-drop-id="${tabs[next]}"]`,
      );
      nextEl?.focus();
    }
  };

  /*
   * 拖拽指示条画在"松手后卡片会落在哪个缝隙"：
   *  · 落点 index 是按"移走被拖页签之后"的列表算的（与 moveCardIds 一致）；
   *  · 但渲染时被拖页签仍半透明地留在原位，所以同侧拖到它后面时缝隙要补一格；
   *  · 跨侧拖动时目标侧列表里没有它，直接用落点下标。
   */
  const draggedHere = draggingCard?.side === side;
  const draggedIndex = draggedHere && draggingCard ? tabs.indexOf(draggingCard.cardId) : -1;
  const indicatorAt = (index: number) => {
    if (!draggingCard || dropTarget?.side !== side) return null;
    const shown =
      draggedHere && draggedIndex >= 0 && dropTarget.index >= draggedIndex
        ? dropTarget.index + 1
        : dropTarget.index;
    return shown === index ? (
      <span data-drop-indicator className="my-1 w-0.5 shrink-0 rounded bg-primary-500" />
    ) : null;
  };

  const hint = active ? tabHint?.(active) : undefined;

  return (
    <div
      ref={(element) => {
        rootRef.current = element;
        registerSidebar(side, element);
      }}
      data-sidebar-stack={side}
      data-sidebar-tabs={side}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div
        role="tablist"
        aria-label={`${sideLabel}页面`}
        className="flex shrink-0 items-stretch gap-0.5 overflow-x-auto border-b border-line-800 bg-surface-900/80 px-1"
      >
        {tabs.map((cardId, index) => {
          const selected = cardId === active;
          const isDragged = draggingCard?.cardId === cardId;
          return (
            <div key={cardId} className="flex shrink-0 items-stretch">
              {indicatorAt(index)}
              <div
                data-drop-item
                data-drop-id={cardId}
                data-card-id={cardId}
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                title={`${cardTitle(cardId)}｜点击切换 · 拖动换位或拖到${otherLabel} · Alt+↑/↓ 换位、Alt+←/→ 换栏`}
                onPointerDown={onTabPointerDown(cardId)}
                onPointerMove={onTabPointerMove}
                onPointerUp={onTabPointerUp}
                onPointerCancel={onTabPointerCancel}
                onKeyDown={onTabKeyDown(cardId)}
                className={`flex cursor-grab items-center gap-1 border-b-2 px-2.5 py-2 text-[11px] font-medium whitespace-nowrap transition select-none active:cursor-grabbing focus:outline-none ${
                  selected
                    ? 'border-primary-500 text-primary-300'
                    : 'border-transparent text-ink-400 hover:text-ink-200'
                } ${isDragged ? 'opacity-40' : ''}`}
              >
                {cardTitle(cardId)}
              </div>
            </div>
          );
        })}
        {indicatorAt(tabs.length)}
        {hint && (
          <span
            title={hint}
            className="ml-auto min-w-0 max-w-[45%] shrink truncate self-center pl-2 text-[10px] text-ink-600"
          >
            {hint}
          </span>
        )}
        {tabs.length === 0 && (
          <span className="px-2 py-2 text-[10px] text-ink-600">
            这里还没有页面 —— 把{otherLabel}的页签拖过来即可
          </span>
        )}
      </div>

      <div
        role="tabpanel"
        aria-label={active ? cardTitle(active) : undefined}
        className="flex min-h-0 flex-1 flex-col"
      >
        {active ? renderPage(active) : null}
      </div>
    </div>
  );
}
