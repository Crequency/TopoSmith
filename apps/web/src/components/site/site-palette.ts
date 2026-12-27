/**
 * 3D 空间画布的调色与信号着色（不依赖 three / DOM 即可单测颜色映射）。
 *
 * 颜色来源：
 *  · 背景 / 辅助线 / 选中 / 文字 / 设备色 → skins.css 的 --skin-canvas-* 与 --skin-device-*，
 *    复用 2D 画布的 currentCanvasPalette()（按 data-skin + data-mode 缓存，换肤只读一次）；
 *  · 墙 / 障碍物的材质色 → schema 的 SITE_MATERIALS（不随皮肤变化，数据驱动）。
 *
 * 传给 THREE.Color 之前把 rgba()/8 位 hex 归一化成不带 alpha 的 rgb()/#rrggbb：
 * three 对 alpha < 1 的 CSS 颜色会打 console.warn，而且 Material.opacity 才该管透明度。
 */

import type { SignalQuality } from '@toposmith/anvil';
import type { DeviceKind } from '@toposmith/schema';
import { currentCanvasPalette } from '../../render/palette';

export interface SitePalette {
  mode: 'light' | 'dark';
  /** 画布底色（容器 CSS 兜底用，也是 fallback 文案底色） */
  background: string;
  /** 地面网格线 / 中线（不带 alpha 的 THREE 安全色） */
  grid: string;
  gridCenter: string;
  gridOpacity: number;
  ink: string;
  inkMuted: string;
  accent: string;
  selection: string;
  warning: string;
  danger: string;
  path: string;
  measure: string;
  cardBg: string;
  cardBorder: string;
  /** 设备类型色（11 种） */
  device: Record<DeviceKind, string>;
}

/**
 * 把任意 CSS 颜色归一化成 THREE.Color 能无警告解析的字符串。
 * 解析不了时回落到 fallback（永远是具体颜色）。
 */
export function opaqueCssColor(value: string, fallback: string): string {
  const v = (value ?? '').trim();
  if (!v) return fallback;

  const hex = /^#([0-9a-f]{3,8})$/i.exec(v);
  if (hex) {
    const raw = hex[1]!;
    if (raw.length === 3 || raw.length === 4) return '#' + raw.slice(0, 3);
    if (raw.length === 6 || raw.length === 8) return '#' + raw.slice(0, 6);
    return fallback;
  }

  const fn = /^(rgba?|hsla?)\(([^)]+)\)$/i.exec(v);
  if (fn) {
    const isRgb = fn[1]!.toLowerCase().startsWith('rgb');
    const parts = fn[2]!.replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
    if (parts.length >= 3) {
      if (isRgb) {
        const channels: number[] = [];
        for (const part of parts.slice(0, 3)) {
          const num = parseFloat(part);
          if (!Number.isFinite(num)) return fallback;
          const scaled = part.endsWith('%') ? (num / 100) * 255 : num;
          channels.push(Math.max(0, Math.min(255, Math.round(scaled))));
        }
        return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
      }
      const h = parseFloat(parts[0]!);
      const s = parseFloat(parts[1]!);
      const l = parseFloat(parts[2]!);
      if (![h, s, l].every(Number.isFinite)) return fallback;
      return `hsl(${h}, ${s}%, ${l}%)`;
    }
    return fallback;
  }

  // 命名色（white / black / ...）交给 THREE.Color；其余（var() 链、color() 等）回落
  return /^[a-z]+$/i.test(v) ? v : fallback;
}

/** 当前皮肤下的 3D 画布调色板 */
export function readSitePalette(): SitePalette {
  const p = currentCanvasPalette();
  const device = {} as Record<DeviceKind, string>;
  for (const kind of Object.keys(p.device) as DeviceKind[]) {
    device[kind] = opaqueCssColor(p.device[kind], '#64748b');
  }
  return {
    mode: p.mode,
    background: p.canvasBg,
    grid: opaqueCssColor(p.grid, '#94a3b8'),
    gridCenter: opaqueCssColor(p.accent, '#38bdf8'),
    gridOpacity: p.mode === 'light' ? 0.3 : 0.24,
    ink: opaqueCssColor(p.text, '#e2e8f0'),
    inkMuted: opaqueCssColor(p.textMuted, '#64748b'),
    accent: opaqueCssColor(p.accent, '#38bdf8'),
    selection: opaqueCssColor(p.selection, '#facc15'),
    warning: opaqueCssColor(p.warning, '#f59e0b'),
    danger: opaqueCssColor(p.danger, '#ef4444'),
    path: opaqueCssColor(p.path, '#4ade80'),
    measure: opaqueCssColor(p.measure, '#22d3ee'),
    cardBg: opaqueCssColor(p.cardBg, '#0f172a'),
    cardBorder: opaqueCssColor(p.cardBorder, '#1e293b'),
    device,
  };
}

/**
 * 估算 RSSI → 质量档位（仅当引擎未给出 quality 时兜底）。
 * 阈值取常见 WiFi 经验值：-55 优 / -67 良 / -78 中 / 更差为弱。
 */
export function qualityForRssi(rssiDbm: number): SignalQuality {
  if (!Number.isFinite(rssiDbm)) return 'weak';
  if (rssiDbm >= -55) return 'excellent';
  if (rssiDbm >= -67) return 'good';
  if (rssiDbm >= -78) return 'fair';
  return 'weak';
}

/** 质量档位 → 波束颜色（全部来自皮肤语义色，浅/深底都可读） */
export function signalColor(
  quality: SignalQuality,
  palette: Pick<SitePalette, 'path' | 'measure' | 'warning' | 'danger'>,
): string {
  switch (quality) {
    case 'excellent':
      return palette.path;
    case 'good':
      return palette.measure;
    case 'fair':
      return palette.warning;
    case 'weak':
    default:
      return palette.danger;
  }
}

/** 质量档位 → 波束不透明度（越差越淡，辅助表达衰减） */
export function signalOpacity(quality: SignalQuality): number {
  switch (quality) {
    case 'excellent':
      return 0.92;
    case 'good':
      return 0.82;
    case 'fair':
      return 0.68;
    case 'weak':
    default:
      return 0.55;
  }
}
