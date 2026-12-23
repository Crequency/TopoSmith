/**
 * 右侧栏：检查器 / 连通性诊断 / 矩阵 / 场景对比 / 教学判分（FR-60 / FR-70）
 *
 * 右侧栏与左侧栏共用 `SidebarTabs`：五页用**页签**切换，一次显示一页，页签可拖动换位、
 * 也可拖到左侧栏或把左侧页签拖过来。旧版的上下堆叠（`SidebarStack`）保留作兼容，
 * 右侧栏不再使用它 —— 所以 `weights` / `collapsed` 对这里不再起作用。
 *
 * "清空 DNS 缓存"是诊断页的动作，随诊断内容一起渲染（Diagnostics 顶部），
 * 这样诊断页被拖到左侧栏时动作也跟着页面走；检查器的提示则作为页签条尾部的小字。
 */

import { renderSidebarCard, sidebarCardHint } from './cards';
import { SidebarResizer, useSidebarBounds } from './SidebarResizer';
import { SidebarTabs } from './SidebarTabs';

export function RightSidebar() {
  const { width } = useSidebarBounds('right');

  return (
    <>
      <SidebarResizer side="right" />
      <aside
        data-sidebar="right"
        style={{ width }}
        className="flex min-h-0 shrink-0 flex-col bg-surface-900"
      >
        <SidebarTabs side="right" renderPage={renderSidebarCard} tabHint={sidebarCardHint} />
      </aside>
    </>
  );
}
