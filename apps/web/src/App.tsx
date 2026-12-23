/**
 * TopoSmith 主界面
 *
 * 布局：顶部工具栏 / 左侧设备目录 / 中间画布 / 右侧「检查器 + 诊断」。
 * 两侧侧栏的宽度可拖（FR-69），侧栏内容是**卡片栈**（FR-70）：
 * 卡片标题可拖动排序、可拖到另一侧栏、可折叠 —— 右侧栏的卡片之间还能拖高度比例。
 * 命令菜单（FR-71）挂在最外层，`Ctrl/Cmd+Shift+P` 由画布的全局键盘处理触发。
 */

import { useEffect } from 'react';
import { decodeScenarioHash } from './lib/share';
import { TopologyCanvas } from './render/Canvas';
import { CommandPalette } from './components/CommandPalette';
import { LeftPanel } from './components/LeftPanel';
import { RightSidebar } from './components/RightSidebar';
import { Toast } from './components/Toast';
import { Toolbar } from './components/Toolbar';
import { SkinOrnaments } from './components/SkinOrnaments';
import { useApp } from './state/store';

export default function App() {
  const fitView = useApp((s) => s.fitView);
  const resetScenario = useApp((s) => s.resetScenario);
  const loadScenario = useApp((s) => s.loadScenario);
  const showToast = useApp((s) => s.showToast);
  const hasStored = useApp((s) => s.scenario.devices.length > 0);

  // 初次挂载：如果没有历史拓扑，直接给出预置场景的合适视野
  useEffect(() => {
    if (hasStored) fitView();
    // 只在挂载时执行一次：后续的视野由用户控制
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * 分享链接（FR-24）：#s=v1.<base64url>
   *
   * 打开链接时先解码，成功后替换当前场景；无论成功失败都把 hash 清掉 ——
   * 否则用户之后再刷新会重新加载链接里的旧场景，覆盖掉他刚做的修改。
   * 解码是异步的（CompressionStream），用 cancelled 防止组件卸载后 setState。
   */
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith('#s=')) return;
    let cancelled = false;
    void (async () => {
      const decoded = await decodeScenarioHash(hash);
      if (cancelled) return;
      if (decoded.ok) {
        loadScenario(decoded.scenario);
        showToast(
          '已从分享链接载入场景「' + decoded.scenario.name + '」。链接内容只存在浏览器本地。',
          'info',
        );
      } else {
        showToast('分享链接无法打开：' + decoded.error, 'error');
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    })();
    return () => {
      cancelled = true;
    };
    // 只处理首次加载的 hash；后续 hash 变化不在产品范围内
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden bg-surface-950 text-ink-100"
      /*
       * 拦截浏览器原生右键菜单（FR-81）。
       *
       * 这是一个"应用"而不是网页：右键在画布上是上下文菜单，在两侧栏与工具栏上
       * 也没有什么原生菜单该做的事，留着它只会盖住应用自己的界面。
       * **输入框与可编辑区例外** —— 那里原生的右键菜单是"粘贴 IP / SSID"的入口，
       * 拦掉它等于砍掉一个高频操作。
       *
       * 用冒泡末端的兜底而不是给每个组件都加一遍：新加的界面表面自动被覆盖，
       * 不会出现"某处漏了、某处又拦了"的不一致。
       */
      onContextMenu={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
        event.preventDefault();
      }}
    >
      <Toolbar />

      <div className="flex min-h-0 flex-1">
        <LeftPanel />

        <main className="relative min-w-0 flex-1">
          <TopologyCanvas />

          {/* 皮肤签名装饰（纯装饰层，pointer-events: none；不改画布/命中/布局） */}
          <SkinOrnaments />

          {!hasStored && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="rounded-xl border border-line-800 bg-surface-900/90 p-6 text-center">
                <h2 className="text-sm font-semibold text-ink-200">画布是空的</h2>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-400">
                  从左侧设备目录拖入设备，用「连线」按钮连接端口；
                  或者直接加载预置的家庭网络场景看四类诊断怎么工作。
                </p>
                <div className="mt-3 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={resetScenario}
                    className="rounded-md border border-primary-500 bg-primary-600 px-3 py-1.5 text-xs font-medium text-on-emphasis hover:bg-primary-500"
                  >
                    加载预置场景
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>

        <RightSidebar />
      </div>

      <CommandPalette />
      <Toast />
    </div>
  );
}
