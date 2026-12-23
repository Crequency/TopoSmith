/**
 * 外观（Skin）设置
 *
 * 放在 SettingsDialog 里，只负责「外观」这一节：
 *  · 六套皮肤卡片（≥sm 两列，窄屏一列），每张卡片用 registry 里的 preview 色值画一张
 *    16:10 的迷你示意图，并列出名称、英文名、主推/备选、一句话风格与 4 个代表色；
 *  · 浅 / 深 / 跟随系统 分段控件；
 *  · 恢复默认外观（A1 · 跟随系统）。
 *
 * 所有改动直接走 store 的 setAppearance：立即生效、按设备落盘（localStorage），
 * 不写场景、不进分享链接。预览的浅/深跟随 resolveAppearance 解析后的**生效模式**；
 * 系统偏好变化时 store 会更新并触发重渲染。
 *
 * 样式全部走 Tailwind 类（slate / sky 等由 index.css 映射到皮肤令牌），
 * 只有迷你示意图与色点使用 registry 里的预览色值。
 */

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import {
  DEFAULT_APPEARANCE,
  SKINS,
  skinMetaOf,
  type SkinMeta,
  type SkinPreview,
} from '../skins/registry';
import { resolveAppearance } from '../lib/appearance';
import { APPEARANCE_MODES, APPEARANCE_MODE_LABELS } from '../lib/command-menu';
import { useApp } from '../state/store';

/**
 * 单选组的方向键 / Home / End 导航：返回下一个索引，非导航键返回 null。
 * 皮肤卡片与模式分段控件共用；到达两端时循环（与原生 radio group 一致）。
 */
function radioTarget(key: string, index: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** 16:10 迷你示意图：页面底、左栏、两张卡片、一条强调链路、一个警示点 */
function SkinPreview({ preview }: { preview: SkinPreview }): ReactNode {
  return (
    <span
      aria-hidden="true"
      className="block overflow-hidden rounded-md border border-line-800"
    >
      <svg viewBox="0 0 160 100" className="block aspect-[16/10] h-auto w-full">
        {/* 页面底 + 左栏 */}
        <rect x="0" y="0" width="160" height="100" fill={preview.bg} />
        <rect x="0" y="0" width="32" height="100" fill={preview.panel} />
        <line x1="32" y1="0" x2="32" y2="100" stroke={preview.line} strokeWidth="1" />

        {/* 左栏条目：当前项用强调色，其余用弱线 */}
        <rect x="7" y="13" width="18" height="3" rx="1" fill={preview.ink} fillOpacity="0.5" />
        <rect x="5" y="23" width="22" height="7" rx="1" fill={preview.accent} fillOpacity="0.2" />
        <rect x="8" y="25.5" width="16" height="2" rx="1" fill={preview.accent} />
        <rect x="7" y="38" width="18" height="3" rx="1" fill={preview.line} />
        <rect x="7" y="48" width="14" height="3" rx="1" fill={preview.line} />
        <rect x="7" y="58" width="18" height="3" rx="1" fill={preview.line} />

        {/* 画布上的两条弱参考线 */}
        <line x1="32" y1="34" x2="160" y2="34" stroke={preview.line} strokeWidth="0.5" strokeOpacity="0.5" />
        <line x1="32" y1="68" x2="160" y2="68" stroke={preview.line} strokeWidth="0.5" strokeOpacity="0.5" />

        {/* 设备卡片 A */}
        <rect x="42" y="12" width="44" height="30" rx="2" fill={preview.card} stroke={preview.line} strokeWidth="1" />
        <rect x="48" y="18" width="20" height="3" rx="1" fill={preview.ink} />
        <rect x="48" y="25" width="13" height="2" rx="1" fill={preview.ink} fillOpacity="0.5" />
        <rect x="48" y="30" width="24" height="2" rx="1" fill={preview.ink} fillOpacity="0.35" />
        <rect x="48" y="35" width="16" height="2" rx="1" fill={preview.ink} fillOpacity="0.35" />

        {/* 设备卡片 B */}
        <rect x="90" y="52" width="44" height="30" rx="2" fill={preview.card} stroke={preview.line} strokeWidth="1" />
        <rect x="96" y="58" width="18" height="3" rx="1" fill={preview.ink} />
        <rect x="96" y="65" width="13" height="2" rx="1" fill={preview.ink} fillOpacity="0.5" />
        <rect x="96" y="70" width="22" height="2" rx="1" fill={preview.ink} fillOpacity="0.35" />

        {/* 一条强调链路 + 端点，右上角一个警示点 */}
        <path d="M 86 27 H 88 V 67 H 90" fill="none" stroke={preview.accent} strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="86" cy="27" r="2" fill={preview.accent} />
        <circle cx="126" cy="27" r="4" fill={preview.alert} fillOpacity="0.2" />
        <circle cx="126" cy="27" r="2" fill={preview.alert} />
      </svg>
    </span>
  );
}

function SkinCard({
  meta,
  checked,
  preview,
  tabIndex,
  registerRef,
  onSelect,
  onKeyDown,
}: {
  meta: SkinMeta;
  checked: boolean;
  preview: SkinPreview;
  tabIndex: number;
  registerRef: (element: HTMLButtonElement | null) => void;
  onSelect: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}): ReactNode {
  return (
    <button
      ref={registerRef}
      type="button"
      role="radio"
      aria-checked={checked}
      data-skin-id={meta.id}
      tabIndex={tabIndex}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={`flex flex-col gap-2 rounded-lg border p-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-line-900 ${
        checked
          ? 'border-primary-500 bg-primary-500/10 hover:border-primary-400'
          : 'border-line-800 bg-surface-950/40 hover:border-line-600 hover:bg-surface-800/40'
      }`}
    >
      <SkinPreview preview={preview} />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="text-xs font-semibold text-ink-100">{meta.label}</span>
          <span className="text-[10px] tracking-wide text-ink-500">{meta.labelEn}</span>
          <span
            className={`rounded border px-1 py-px text-[10px] leading-none ${
              meta.tag === '主推'
                ? 'border-primary-500/60 bg-primary-500/10 text-primary-300'
                : 'border-line-700 bg-surface-800/60 text-ink-400'
            }`}
          >
            {meta.tag}
          </span>
          {checked && (
            <span className="ml-auto inline-flex items-center gap-0.5 rounded bg-primary-500/20 px-1 py-px text-[10px] font-medium leading-none text-primary-200">
              <span aria-hidden="true">✓</span>
              已选
            </span>
          )}
        </span>
        <span className="text-[10px] leading-snug text-ink-400">{meta.blurb}</span>
        <span className="flex items-center gap-1" aria-hidden="true">
          {meta.swatches.map((color) => (
            <span
              key={color}
              className="h-3 w-3 rounded-sm border border-line-700"
              style={{ backgroundColor: color }}
            />
          ))}
        </span>
      </span>
    </button>
  );
}

export function AppearanceSettings(): ReactNode {
  const settings = useApp((s) => s.settings);
  const setAppearance = useApp((s) => s.setAppearance);
  const appearance = settings.appearance;
  const resolved = resolveAppearance(appearance);
  const resolvedModeLabel = resolved.mode === 'light' ? '浅色' : '深色';
  const currentMeta = skinMetaOf(appearance.skin);

  // roving tabindex：只有选中的那一项在 Tab 顺序里，方向键在组内移动并顺便选中
  const skinRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const modeRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const onSkinKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = radioTarget(event.key, index, SKINS.length);
    if (next === null) return;
    event.preventDefault();
    setAppearance({ skin: SKINS[next]!.id });
    skinRefs.current[next]?.focus();
  };

  const onModeKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = radioTarget(event.key, index, APPEARANCE_MODES.length);
    if (next === null) return;
    event.preventDefault();
    setAppearance({ mode: APPEARANCE_MODES[next]! });
    modeRefs.current[next]?.focus();
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="appearance-settings-title">
      <div className="flex flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span aria-hidden="true" className="flex items-center gap-0.5">
            {currentMeta.swatches.map((color) => (
              <span
                key={color}
                className="h-2 w-2 rounded-sm border border-line-600"
                style={{ backgroundColor: color }}
              />
            ))}
          </span>
          <h3 id="appearance-settings-title" className="text-xs font-semibold text-ink-200">
            外观（Skin）
          </h3>
          <span className="text-[10px] text-ink-500">六种设计语言 × 浅 / 深</span>
        </div>
        <p className="text-[10px] leading-snug text-ink-500">
          切换即时生效，只保存在本机（不同设备各自独立），不会写入场景文件或分享链接；画布的几何、物理与布局都不变，Logo 为 Gate。
        </p>
      </div>

      {/* 皮肤：六选一 */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            id="appearance-skin-group-label"
            className="text-[10px] font-semibold tracking-wide text-ink-400"
          >
            皮肤
          </span>
          <span className="text-[10px] text-ink-500">当前预览：{resolvedModeLabel}</span>
        </div>
        <div
          role="radiogroup"
          aria-labelledby="appearance-skin-group-label"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          {SKINS.map((skin, index) => (
            <SkinCard
              key={skin.id}
              meta={skin}
              checked={appearance.skin === skin.id}
              preview={skin.preview[resolved.mode]}
              tabIndex={appearance.skin === skin.id ? 0 : -1}
              registerRef={(element) => {
                skinRefs.current[index] = element;
              }}
              onSelect={() => setAppearance({ skin: skin.id })}
              onKeyDown={(event) => onSkinKeyDown(event, index)}
            />
          ))}
        </div>
      </div>

      {/* 模式：跟随系统 / 浅色 / 深色 */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            id="appearance-mode-group-label"
            className="text-[10px] font-semibold tracking-wide text-ink-400"
          >
            浅 / 深模式
          </span>
          <span
            data-testid="appearance-effective-mode"
            data-effective-mode={resolved.mode}
            className="text-[10px] text-ink-500"
          >
            当前：{resolvedModeLabel}（{appearance.mode === 'auto' ? '跟随系统' : '已固定'}）
          </span>
        </div>
        <div
          role="radiogroup"
          aria-labelledby="appearance-mode-group-label"
          className="grid w-full grid-cols-3 gap-1 rounded-md border border-line-700 bg-surface-950/40 p-1 sm:w-72"
        >
          {APPEARANCE_MODES.map((mode, index) => {
            const checked = appearance.mode === mode;
            return (
              <button
                key={mode}
                ref={(element) => {
                  modeRefs.current[index] = element;
                }}
                type="button"
                role="radio"
                aria-checked={checked}
                data-mode={mode}
                tabIndex={checked ? 0 : -1}
                onClick={() => setAppearance({ mode })}
                onKeyDown={(event) => onModeKeyDown(event, index)}
                className={`rounded px-3 py-1.5 text-[11px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                  checked
                    ? 'bg-primary-500/20 font-semibold text-primary-200 ring-1 ring-inset ring-primary-500/60'
                    : 'text-ink-400 hover:bg-surface-800/60 hover:text-ink-200'
                }`}
              >
                {APPEARANCE_MODE_LABELS[mode]}
              </button>
            );
          })}
        </div>
      </div>

      {/* 只恢复外观：全局「恢复默认」仍由 SettingsDialog 提供 */}
      <div className="flex items-center justify-between gap-3 rounded-lg border border-line-800 bg-surface-950/40 px-3 py-2">
        <span className="text-[10px] leading-snug text-ink-500">
          恢复默认只改本机外观偏好（A1 测绘图 · 跟随系统），不会影响拓扑与场景。
        </span>
        <button
          type="button"
          onClick={() => setAppearance(DEFAULT_APPEARANCE)}
          className="shrink-0 rounded-md border border-line-700 px-2 py-1 text-[11px] text-ink-300 transition hover:border-line-500 hover:text-ink-100"
        >
          恢复默认外观（A1 · 跟随系统）
        </button>
      </div>
    </section>
  );
}
