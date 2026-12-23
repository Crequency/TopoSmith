/**
 * 无线连接动画（FR-86）——「交互与动画」设置面板
 *
 * 从原 SettingsDialog 里抽出来的可复用小节：全页设置的「交互与动画」直接渲染它。
 * 两层结构对应两组控件：
 *   · 「统一动画」：所有无线设备都用同一个形态（演示 / 截图 / 教学时用）；
 *   · 「遵照每台设备的设置」：每台设备各用各的（默认），没单独设置的走默认形态（信号波）。
 *
 * 界面里把九种形态连同"它表达什么 / 画成什么样"一起列出来：动画不是装饰，
 * 每一种都对应一类真实的无线行为，选型时需要看到这层对应关系。
 * 改完立刻生效（画布重画），不需要确认按钮。
 */

import type { ReactNode } from 'react';
import {
  DEFAULT_WIRELESS_ANIMATION,
  WIRELESS_ANIMATION_META,
  WIRELESS_ANIMATION_STYLES,
  type WirelessAnimationStyle,
} from '@toposmith/schema';
import { Icon, uiIcon } from '../lib/icons';
import { useApp } from '../state/store';

/** 一行形态：单选按钮 + 名称 + 英文名 + "表达什么 / 画成什么样" */
function StyleOption({
  style,
  checked,
  onSelect,
}: {
  style: WirelessAnimationStyle;
  checked: boolean;
  onSelect: () => void;
}) {
  const meta = WIRELESS_ANIMATION_META[style];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      data-style={style}
      onClick={onSelect}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left transition focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:outline-none ${
        checked
          ? 'border-primary-500 bg-primary-500/10'
          : 'border-line-800 bg-surface-950/40 hover:border-line-600 hover:bg-surface-800/40'
      }`}
    >
      <span
        className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
          checked ? 'border-primary-400' : 'border-line-600'
        }`}
        aria-hidden
      >
        {checked && <span className="h-2 w-2 rounded-full bg-primary-400" />}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span className="text-xs font-medium text-ink-100">{meta.label}</span>
          <span className="text-[10px] text-ink-500">{meta.latin}</span>
          {style === DEFAULT_WIRELESS_ANIMATION && (
            <span className="rounded bg-surface-800 px-1 text-[10px] text-ink-400">默认</span>
          )}
        </span>
        <span className="text-[10px] leading-snug text-ink-400">
          {meta.form}
          <span className="text-ink-600"> · {meta.scene}</span>
        </span>
      </span>
    </button>
  );
}

export function WirelessAnimationSettings(): ReactNode {
  const settings = useApp((s) => s.settings);
  const setWirelessAnimation = useApp((s) => s.setWirelessAnimation);

  const setting = settings.wirelessAnimation;
  const unified = setting.mode === 'unified';
  const unifiedStyle = unified ? setting.style : DEFAULT_WIRELESS_ANIMATION;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-2.5 rounded-xl border border-line-800 bg-surface-900/60 px-3.5 py-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line-700 bg-surface-950/40 text-primary-400"
        >
          <Icon node={uiIcon('animation')} size={15} />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 id="wireless-animation-title" className="text-xs font-semibold text-ink-200">
              无线连接动画
            </h3>
            <span className="text-[10px] tracking-wide text-ink-500">FR-86</span>
          </div>
          <p className="text-[10px] leading-relaxed text-ink-500">
            动画由
            <b className="font-medium text-ink-400">提供无线接入的那台设备</b>
            决定（AP、家用网关的无线侧、基站）—— 它画的是“这个无线信号长什么样”。终端一侧不需要设置。
          </p>
        </div>
      </div>

      {/* 模式：统一覆盖 or 遵照设备 */}
      <div role="radiogroup" aria-label="动画设置模式" className="flex flex-col gap-2">
        <button
          type="button"
          role="radio"
          aria-checked={unified}
          data-mode="unified"
          onClick={() => setWirelessAnimation({ mode: 'unified', style: unifiedStyle })}
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left transition focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:outline-none ${
            unified
              ? 'border-primary-500 bg-primary-500/10'
              : 'border-line-800 bg-surface-950/40 hover:border-line-600'
          }`}
        >
          <span
            className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
              unified ? 'border-primary-400' : 'border-line-600'
            }`}
            aria-hidden
          >
            {unified && <span className="h-2 w-2 rounded-full bg-primary-400" />}
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-ink-100">
              统一动画：覆盖所有无线设备
            </span>
            <span className="text-[10px] text-ink-400">
              忽略每台设备的单独设置，全部用下面选中的那一种（演示、截图、教学时最省心）
            </span>
          </span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={!unified}
          data-mode="per-device"
          onClick={() => setWirelessAnimation({ mode: 'per-device' })}
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left transition focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:outline-none ${
            !unified
              ? 'border-primary-500 bg-primary-500/10'
              : 'border-line-800 bg-surface-950/40 hover:border-line-600'
          }`}
        >
          <span
            className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
              !unified ? 'border-primary-400' : 'border-line-600'
            }`}
            aria-hidden
          >
            {!unified && <span className="h-2 w-2 rounded-full bg-primary-400" />}
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-ink-100">
              遵照每台设备的设置（默认）
            </span>
            <span className="text-[10px] text-ink-400">
              在设备面板的「无线」一节里为单个设备指定；没指定的用默认动画「信号波」
            </span>
          </span>
        </button>
      </div>

      {/* 统一模式下才需要选形态；遵照设备时列出形态只是"可选项说明" */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-semibold tracking-wide text-ink-400">
            {unified ? '统一使用的动画' : '可选动画（在设备面板里逐台指定）'}
          </span>
          <span className="text-[10px] text-ink-500">
            {unified
              ? `当前：${WIRELESS_ANIMATION_META[unifiedStyle].label}`
              : '当前：遵照每台设备（默认信号波）'}
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label="无线动画表现形式"
          className={`grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3 ${unified ? '' : 'opacity-60'}`}
        >
          {WIRELESS_ANIMATION_STYLES.map((style) => (
            <StyleOption
              key={style}
              style={style}
              checked={unified && unifiedStyle === style}
              onSelect={() => setWirelessAnimation({ mode: 'unified', style })}
            />
          ))}
        </div>
        {!unified && (
          <p className="text-[10px] leading-snug text-ink-500">
            点任意一种即切换为「统一动画」并用它覆盖全部设备。
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-800 bg-surface-950/40 px-3.5 py-3">
        <span className="max-w-xl text-[10px] leading-relaxed text-ink-500">
          设置是<b className="font-medium text-ink-400">使用偏好</b>，与拓扑分开落盘：换场景、清空拓扑、导出 / 导入都不会动它。单台设备的动画在设备面板的「无线」一节里指定。
        </span>
        <button
          type="button"
          onClick={() => setWirelessAnimation({ mode: 'per-device' })}
          title="把无线动画恢复为默认：遵照每台设备（默认信号波）"
          className="shrink-0 rounded-md border border-line-700 px-2.5 py-1 text-[11px] text-ink-300 transition hover:border-line-500 hover:text-ink-100 focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          disabled={!unified}
        >
          恢复默认动画（信号波 · 遵照每台设备）
        </button>
      </div>
    </div>
  );
}
