/**
 * 常规设置：版本、本地存储位置与「恢复默认设置」
 *
 * 恢复默认只改使用偏好（外观 + 无线动画），不碰拓扑、侧栏布局与最近设备 ——
 * 与旧 SettingsDialog 里的「恢复默认」是同一个 store 动作（resetSettings），
 * 只是搬到了一个更符合预期、也更容易找到的位置。
 * 真正的「恢复默认外观」「恢复默认动画」分别留在各自分类里，三者互不混淆。
 */

import type { ReactNode } from 'react';
import { Icon, uiIcon } from '../lib/icons';
import { LAYOUT_STORAGE_KEY } from '../lib/panels';
import { APP_VERSION } from '../lib/project';
import { SETTINGS_STORAGE_KEY } from '../lib/settings';
import { SCENARIO_STORAGE_KEY, useApp } from '../state/store';

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-3 border-b border-line-800 py-2.5 last:border-b-0">
      <span className="w-[76px] shrink-0 text-[11px] text-ink-500">{label}</span>
      <span className="min-w-0 flex-1 text-[11px] leading-relaxed text-ink-300">{children}</span>
    </div>
  );
}

function StorageKey({ children }: { children: string }) {
  return (
    <code className="rounded border border-line-800 bg-surface-800/60 px-1 py-px font-mono text-[10px] text-ink-400">
      {children}
    </code>
  );
}

export function GeneralSettings(): ReactNode {
  const resetSettings = useApp((s) => s.resetSettings);

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-line-800 bg-surface-900/60 px-4 py-1">
        <InfoRow label="版本">
          <span className="font-mono text-ink-200">v{APP_VERSION}</span>（M0）
        </InfoRow>
        <InfoRow label="存储位置">
          全部留在本机浏览器（localStorage）；没有任何后端，也不会向外发送拓扑
        </InfoRow>
        <InfoRow label="场景">
          当前拓扑自动保存在本机 <StorageKey>{SCENARIO_STORAGE_KEY}</StorageKey>，可导出 JSON 或生成分享链接
        </InfoRow>
        <InfoRow label="偏好">
          外观、交互与动画偏好单独保存在 <StorageKey>{SETTINGS_STORAGE_KEY}</StorageKey>，换场景、清空拓扑、导入 / 导出都不会动它
        </InfoRow>
        <InfoRow label="布局">
          侧栏页签顺序、宽度、折叠状态与「最近」设备单独保存在 <StorageKey>{LAYOUT_STORAGE_KEY}</StorageKey>
        </InfoRow>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-800 bg-surface-950/40 px-4 py-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs font-semibold text-ink-200">恢复默认设置</span>
          <span className="max-w-xl text-[10px] leading-relaxed text-ink-500">
            把外观恢复为 A1 测绘图（跟随系统），无线动画恢复为「遵照每台设备」（信号波）。不会影响拓扑、侧栏布局与最近设备。
          </span>
        </div>
        <button
          type="button"
          onClick={resetSettings}
          title="恢复默认外观与无线动画设置（不影响拓扑）"
          className="flex shrink-0 items-center gap-1.5 rounded-md border border-line-700 bg-surface-800/60 px-2.5 py-1.5 text-[11px] font-medium text-ink-200 transition hover:border-line-500 hover:text-ink-100 focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:outline-none"
        >
          <Icon node={uiIcon('replay')} size={13} />
          恢复默认设置
        </button>
      </div>

      <p className="text-[10px] leading-relaxed text-ink-500">
        所有改动即时生效，不需要保存或确认。设置与拓扑分开保存；导出场景或生成分享链接都不会带上这些偏好。
      </p>
    </div>
  );
}
