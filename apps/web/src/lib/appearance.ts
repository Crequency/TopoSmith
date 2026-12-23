/**
 * 外观（Skin）的规范化与应用。
 *
 * 纯逻辑（normalize / resolve）与 DOM 应用分开：前者可在 Node 单测里跑，后者在浏览器里
 * 只做「改 data 属性 + meta + color-scheme」这一件事，不触发 React 重渲染、不写场景。
 *
 * `mode: 'auto'` 表示跟随系统；DOM 上的 `data-mode` 始终是解析后的 `light` / `dark`，
 * CSS 只认这两态。`data-mode` 与 `data-skin` 一起决定 skins.css 里的那一个块。
 */

import {
  DEFAULT_APPEARANCE,
  isAppearanceMode,
  isSkinId,
  type Appearance,
  type AppearanceMode,
  type ResolvedMode,
  type SkinId,
} from '../skins/registry';

export function normalizeAppearance(raw: unknown): Appearance {
  if (!raw || typeof raw !== 'object') return DEFAULT_APPEARANCE;
  const value = raw as { skin?: unknown; mode?: unknown };
  const skin: SkinId = isSkinId(value.skin) ? value.skin : DEFAULT_APPEARANCE.skin;
  const mode: AppearanceMode = isAppearanceMode(value.mode) ? value.mode : DEFAULT_APPEARANCE.mode;
  return { skin, mode };
}

/** 读系统偏好；没有 matchMedia（旧环境 / Node）时按浅色处理。 */
export function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveAppearanceMode(
  appearance: Appearance,
  prefersDark: boolean = systemPrefersDark(),
): ResolvedMode {
  if (appearance.mode === 'auto') return prefersDark ? 'dark' : 'light';
  return appearance.mode;
}

export function resolveAppearance(
  appearance: Appearance,
  prefersDark: boolean = systemPrefersDark(),
): { skin: SkinId; mode: ResolvedMode } {
  return { skin: appearance.skin, mode: resolveAppearanceMode(appearance, prefersDark) };
}

/**
 * 把外观写到 `<html>` 上。
 * - 先改 data-skin / data-mode（CSS 变量立刻生效），再更新 meta 与 color-scheme；
 * - `getComputedStyle` 读 `--skin-theme-color` 必须发生在 data 属性改完之后；
 * - 无 document 时直接返回（Node 单测 / 预渲染安全）。
 */
export function applyAppearance(appearance: Appearance): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveAppearance(appearance);
  const root = document.documentElement;
  root.dataset.skin = resolved.skin;
  root.dataset.mode = resolved.mode;
  root.style.colorScheme = resolved.mode;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    const theme = getComputedStyle(root).getPropertyValue('--skin-theme-color').trim();
    if (theme) meta.content = theme;
  }
}

/** 给 UI / 测试用：当前生效的模式（DOM 上已解析的值）。 */
export function appliedMode(): ResolvedMode | null {
  if (typeof document === 'undefined') return null;
  const mode = document.documentElement.dataset.mode;
  return mode === 'light' || mode === 'dark' ? mode : null;
}
