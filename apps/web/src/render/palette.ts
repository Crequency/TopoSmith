/**
 * 画布调色板（Canvas palette）
 *
 * 画布 / 信号覆盖层 / 速率色之外的 SVG 颜色都集中从这里读：
 *   · 颜色来源是 skins.css 里的 `--skin-canvas-*` / `--skin-device-*` / `--skin-font-*`；
 *   · 这些变量的值必须是**具体颜色/字体字符串**（hex / rgb() / hsl() / 字体栈），
 *     不能是 `var()` 链 —— Canvas 拿到的是原始字符串，不会解析变量引用；
 *   · 按 `data-skin + '|' + data-mode` 缓存：换肤只读一次 CSS，绝不每帧 `getComputedStyle`；
 *   · 没有 DOM（Node 单测）或 CSS 尚未加载时回落到 `DEFAULT_PALETTE`（当前深色观感），
 *     因此渲染永远有颜色可用。
 *
 * 几何 / 物理 / LOD / 命中常量不在这里，也不能随皮肤变化 —— 见
 * `TECH-IMPLEMENTATION.md` §4.3.5 与 `CANVAS-CONTRACT.md`。
 *
 * 颜色语义（不可随皮肤改变色相顺序）：
 *   设备类型 = `--skin-device-*`；选中 = selection；诊断路径 = path；流向 = flow-ok/flow-fail；
 *   速率色仍由 `lib/speed-color.ts` 生成（固定红→绿色相锚点，只随明暗模式调 L/S）。
 */

import type { DeviceKind } from '@toposmith/schema';
import type { ResolvedMode, SkinId } from '../skins/registry';

/** 画布字体栈默认值：与 draw.ts 原先的 UI_FONT / MONO_FONT 保持一致（默认暗色不回归） */
export const DEFAULT_FONT_SANS =
  "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC', ui-sans-serif, system-ui, sans-serif";
export const DEFAULT_FONT_MONO = "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace";

/* ────────────────────────────── 画布母题（motifs） ────────────────────────────── */

/**
 * 画布母题：皮肤之间**离散**的视觉语言差异，由数据驱动，draw.ts 只按字段分支，
 * 不识别具体皮肤 id。
 *
 * 这些枚举没有做成 CSS 颜色 token，因为它们在 `skins.css` 里本来就没有对应变量；
 * 皮肤值集中在下面 `SKIN_MOTIFS` 表里。若将来 `skins.css` 想接管，也可以写同名
 * `--skin-canvas-*` 自定义属性覆盖（见 `currentCanvasPalette()`）。
 */
export const COVERAGE_TEXTURES = ['flat', 'hatch', 'dots'] as const;
export type CoverageTexture = (typeof COVERAGE_TEXTURES)[number];
export const GRID_STYLES = ['lines', 'dots'] as const;
export type GridStyle = (typeof GRID_STYLES)[number];
export const CARD_TITLE_STYLES = ['default', 'inverse'] as const;
export type CardTitleStyle = (typeof CARD_TITLE_STYLES)[number];
export const SPEED_LABEL_STYLES = ['pill', 'block'] as const;
export type SpeedLabelStyle = (typeof SPEED_LABEL_STYLES)[number];
export const CARD_CODES = ['none', 's-index'] as const;
export type CardCode = (typeof CARD_CODES)[number];

/** 一套皮肤的完整画布母题数据 */
export interface CanvasMotifs {
  /** 覆盖区纹理：平涂 / 45° 排线（A1）/ 点阵（A2） */
  coverageTexture: CoverageTexture;
  /** 网格样式：线网格 / 点阵网格（C1） */
  gridStyle: GridStyle;
  /** 设备卡片标题：默认文字 / 黑底反白标题条（A2） */
  cardTitleStyle: CardTitleStyle;
  /** 速率标签：圆角胶囊 / 硬边方块（A2） */
  speedLabelStyle: SpeedLabelStyle;
  /** 反白标题条右侧短码：不显示 / 按 world.ordered 序号显示 S-01…（A2） */
  cardCode: CardCode;
  /** 反白标题条底色（仅 cardTitleStyle='inverse' 使用） */
  cardTitleBg: string;
  /** 反白标题条文字色（仅 cardTitleStyle='inverse' 使用） */
  cardTitleInk: string;
}

/** 未匹配到皮肤时的母题（= 其他皮肤保持原观感：平涂、线网格、默认卡头、胶囊标签） */
export const DEFAULT_MOTIFS: CanvasMotifs = {
  coverageTexture: 'flat',
  gridStyle: 'lines',
  cardTitleStyle: 'default',
  speedLabelStyle: 'pill',
  cardCode: 'none',
  cardTitleBg: '#0f172a',
  cardTitleInk: '#e2e8f0',
};

/** 皮肤 → 画布母题。除 A1 / A2 / C1 外全部保持默认母题。 */
export const SKIN_MOTIFS: Record<SkinId, CanvasMotifs> = {
  'a1-survey': { ...DEFAULT_MOTIFS, coverageTexture: 'hatch' },
  'c1-workbench': { ...DEFAULT_MOTIFS, gridStyle: 'dots' },
  'a2-swiss': {
    ...DEFAULT_MOTIFS,
    coverageTexture: 'dots',
    cardTitleStyle: 'inverse',
    speedLabelStyle: 'block',
    cardCode: 's-index',
    // A2 反白印刷：黑标题条 + 纸白字在浅 / 深两种模式下都保持一致
    cardTitleBg: '#111110',
    cardTitleInk: '#f7f6f1',
  },
  'b2-rackface': { ...DEFAULT_MOTIFS },
  'b4-blueprint': { ...DEFAULT_MOTIFS },
  'b1-oscilloscope': { ...DEFAULT_MOTIFS },
};

/**
 * 画布用到的全部颜色 / 字体 token。
 *
 * 字段名按用途分组；每个字段在 `currentCanvasPalette()` 里对应一个或多个
 * `--skin-canvas-*` 变量（个别字段有兼容回退链）。
 */
export interface CanvasPalette {
  /** 解析后的明暗模式（'auto' 已在 DOM data-mode 上解析过）；速率色按它选 L/S */
  mode: ResolvedMode;
  fontSans: string;
  fontMono: string;

  /** 画布母题（数据驱动；draw.ts 只按这些字段分支） */
  motifs: CanvasMotifs;

  /** 画布容器底色（--skin-canvas-bg；新 token，回退 --skin-surface-canvas / #020617） */
  canvasBg: string;

  grid: string;
  cardBg: string;
  cardBorder: string;
  cardPanel: string;
  cardDivider: string;
  text: string;
  textMuted: string;
  textAddress: string;

  accent: string;
  guide: string;
  marqueeFill: string;
  linkDraft: string;
  linkDraftDot: string;
  labelActiveStroke: string;
  labelActiveFill: string;
  labelBg: string;
  measure: string;
  measureFill: string;
  handleHot: string;
  handleFill: string;
  handleStroke: string;
  warning: string;
  danger: string;
  dangerInk: string;
  path: string;
  pathInk: string;
  cableOutline: string;
  selection: string;
  selectionSoft: string;

  flowOk: string;
  flowFail: string;
  flowHintBg: string;
  flowHintBorder: string;
  flowHintInk: string;
  flowStop: string;

  buttonHover: string;
  buttonBg: string;
  resizeEdge: string;

  portLabel: string;
  portUnlinked: string;
  portFill: string;
  portGhost: string;
  portGhostFill: string;

  tooltipBg: string;
  tooltipBorder: string;
  tooltipInk: string;

  rackBody: string;
  rackBodyHover: string;
  rackBorder: string;
  rackPanelFront: string;
  rackPanelRear: string;
  rackRail: string;
  rackSlotUsed: string;
  rackSlotEmpty: string;
  rackUUsed: string;
  rackUEmpty: string;
  rackHeaderBg: string;
  rackHeaderHover: string;
  rackButtonBg: string;
  rackButtonHoverSoft: string;
  rackTexture: string;
  rackTextMuted: string;

  faceFront: string;
  faceRear: string;
  faceHot: string;

  signalGlow: string;
  switchWarn: string;

  /** 设备类型色（11 种）；卡片色条、图标、覆盖圈、信号波 tint 共用 */
  device: Record<DeviceKind, string>;
}

/** 默认暗色观感 = 迁移前 draw.ts / signal-styles.ts 的颜色字面量 */
export const DEFAULT_PALETTE: CanvasPalette = {
  mode: 'dark',
  fontSans: DEFAULT_FONT_SANS,
  fontMono: DEFAULT_FONT_MONO,

  motifs: DEFAULT_MOTIFS,

  canvasBg: '#020617',

  grid: 'rgba(148, 163, 184, 0.10)',
  cardBg: '#0f172a',
  cardBorder: '#1e293b',
  cardPanel: 'rgba(148, 163, 184, 0.07)',
  cardDivider: 'rgba(148, 163, 184, 0.18)',
  text: '#e2e8f0',
  textMuted: '#64748b',
  textAddress: '#94a3b8',

  accent: '#38bdf8',
  guide: 'rgba(56, 189, 248, 0.85)',
  marqueeFill: 'rgba(56, 189, 248, 0.12)',
  linkDraft: 'rgba(56, 189, 248, 0.9)',
  linkDraftDot: 'rgba(56, 189, 248, 0.95)',
  labelActiveStroke: 'rgba(56, 189, 248, 0.95)',
  labelActiveFill: 'rgba(56, 189, 248, 0.18)',
  labelBg: 'rgba(2, 6, 23, 0.88)',
  measure: '#22d3ee',
  measureFill: 'rgba(34, 211, 238, 0.12)',
  handleHot: '#f8fafc',
  handleFill: 'rgba(15, 23, 42, 0.9)',
  handleStroke: 'rgba(226, 232, 240, 0.9)',
  warning: '#f59e0b',
  danger: '#ef4444',
  dangerInk: '#fca5a5',
  path: '#4ade80',
  pathInk: '#052e16',
  cableOutline: 'rgba(2, 6, 23, 0.9)',
  selection: '#facc15',
  selectionSoft: 'rgba(250, 204, 21, 0.55)',

  flowOk: '#22d3ee',
  flowFail: '#f87171',
  flowHintBg: 'rgba(12, 74, 110, 0.92)',
  flowHintBorder: 'rgba(186, 230, 253, 0.5)',
  flowHintInk: '#bae6fd',
  flowStop: 'rgba(248, 113, 113, 0.9)',

  buttonHover: 'rgba(56, 189, 248, 0.3)',
  buttonBg: 'rgba(51, 65, 85, 0.85)',
  resizeEdge: 'rgba(56, 189, 248, 0.55)',

  portLabel: '#7c8ba1',
  portUnlinked: '#64748b',
  portFill: 'rgba(15, 23, 42, 0.55)',
  portGhost: '#94a3b8',
  portGhostFill: 'rgba(148, 163, 184, 0.12)',

  tooltipBg: 'rgba(2, 6, 23, 0.94)',
  tooltipBorder: 'rgba(148, 163, 184, 0.45)',
  tooltipInk: '#e2e8f0',

  rackBody: '#0b1220',
  rackBodyHover: '#0a0f1d',
  rackBorder: '#334155',
  rackPanelFront: 'rgba(15, 23, 42, 0.75)',
  rackPanelRear: 'rgba(30, 41, 59, 0.55)',
  rackRail: 'rgba(51, 65, 85, 0.75)',
  rackSlotUsed: 'rgba(56, 189, 248, 0.07)',
  rackSlotEmpty: 'rgba(100, 116, 139, 0.35)',
  rackUUsed: '#7dd3fc',
  rackUEmpty: '#475569',
  rackHeaderBg: 'rgba(15, 23, 42, 0.96)',
  rackHeaderHover: 'rgba(12, 74, 110, 0.95)',
  rackButtonBg: 'rgba(51, 65, 85, 0.9)',
  rackButtonHoverSoft: 'rgba(56, 189, 248, 0.16)',
  rackTexture: 'rgba(148, 163, 184, 0.12)',
  rackTextMuted: '#64748b',

  faceFront: '#7dd3fc',
  faceRear: '#fbbf24',
  faceHot: '#e0f2fe',

  signalGlow: '#ffffff',
  switchWarn: '#fbbf24',

  device: {
    ont: '#0284c7',
    router: '#16a34a',
    switch: '#9333ea',
    computer: '#d97706',
    mobile: '#e11d48',
    embedded: '#0d9488',
    ap: '#4f46e5',
    // 基站用紫色，与 WiFi AP 的靛蓝区分开：一张图里同时有两种无线时一眼可辨
    'base-station': '#a855f7',
    olt: '#0891b2',
    cloud: '#475569',
    rack: '#334155',
  },
};

let cache: { key: string; palette: CanvasPalette } | null = null;

/**
 * 给任意 CSS 颜色（hex / rgb() / hsl()）加 / 改透明度。
 *
 * 画布大量使用"设备色 + alpha"（覆盖圈填充、描边）与"信号高光 + alpha"；
 * 皮肤 token 可以给 hex / rgb() / hsl() 的具体色，这里统一转成带 alpha 的串。
 * 解析不了的原样返回（至少不会把颜色弄丢）。
 */
export function withAlpha(color: string, alpha: number): string {
  const value = color.trim();
  const a = Math.min(1, Math.max(0, alpha));

  const hex = /^#([0-9a-f]{3,8})$/i.exec(value);
  if (hex) {
    const raw = hex[1] as string;
    let r: number;
    let g: number;
    let b: number;
    if (raw.length === 3 || raw.length === 4) {
      r = parseInt(raw[0]! + raw[0]!, 16);
      g = parseInt(raw[1]! + raw[1]!, 16);
      b = parseInt(raw[2]! + raw[2]!, 16);
    } else if (raw.length === 6 || raw.length === 8) {
      r = parseInt(raw.slice(0, 2), 16);
      g = parseInt(raw.slice(2, 4), 16);
      b = parseInt(raw.slice(4, 6), 16);
    } else {
      return value;
    }
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  const rgb = /^rgba?\(([^)]+)\)$/i.exec(value);
  if (rgb) {
    const parts = rgb[1]!.replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
    if (parts.length >= 3) {
      const channel = (part: string): number =>
        part.endsWith('%') ? (parseFloat(part) / 100) * 255 : parseFloat(part);
      const r = channel(parts[0]!);
      const g = channel(parts[1]!);
      const b = channel(parts[2]!);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
      }
    }
  }

  const hsl = /^hsla?\(([^)]+)\)$/i.exec(value);
  if (hsl) {
    const parts = hsl[1]!.replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
    if (parts.length >= 3) {
      const h = parseFloat(parts[0]!);
      const s = parseFloat(parts[1]!);
      const l = parseFloat(parts[2]!);
      if (Number.isFinite(h) && Number.isFinite(s) && Number.isFinite(l)) {
        return `hsla(${h}, ${s}%, ${l}%, ${a})`;
      }
    }
  }

  return value;
}

/** 读第一个有值的 token（兼容 skins.css 的别名 / 旧 token 名） */
function readToken(
  style: CSSStyleDeclaration,
  names: readonly string[],
  fallback: string,
): string {
  for (const name of names) {
    const value = style.getPropertyValue(name).trim();
    if (value) return value;
  }
  return fallback;
}

/** 读一个枚举型母题 token；值不在白名单内（或未定义）时回落到皮肤表里的值 */
function readMotif<T extends string>(
  style: CSSStyleDeclaration,
  name: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const value = style.getPropertyValue(name).trim();
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/**
 * 当前生效的画布调色板。
 *
 * 缓存键 = `data-skin | data-mode`（applyAppearance 先把两者写到 <html>，再更新 store，
 * 所以订阅 appearance 的组件重渲染时读到的已经是新皮肤）。无 DOM 时返回默认暗色。
 */
export function currentCanvasPalette(): CanvasPalette {
  if (typeof document === 'undefined') return DEFAULT_PALETTE;
  const root = document.documentElement;
  const skin = root.dataset.skin ?? 'default';
  const mode: ResolvedMode = root.dataset.mode === 'light' ? 'light' : 'dark';
  const key = `${skin}|${mode}`;
  if (cache?.key === key) return cache.palette;
  if (typeof getComputedStyle !== 'function') return DEFAULT_PALETTE;

  const style = getComputedStyle(root);
  const token = (fallback: string, ...names: string[]): string =>
    readToken(style, names, fallback);
  /** 字体栈可能跨行书写：压成单行，避免换行破坏 Canvas 的 ctx.font 解析 */
  const fontToken = (fallback: string, ...names: string[]): string =>
    token(fallback, ...names).replace(/\s+/g, ' ').trim();
  const d = DEFAULT_PALETTE;
  // 皮肤表里的母题是基线；skins.css 若提供 --skin-canvas-* 同名 token 则以 CSS 为准
  const baseMotifs = (SKIN_MOTIFS as Record<string, CanvasMotifs | undefined>)[skin] ?? DEFAULT_MOTIFS;
  const motifs: CanvasMotifs = {
    coverageTexture: readMotif(style, '--skin-canvas-coverage-texture', COVERAGE_TEXTURES, baseMotifs.coverageTexture),
    gridStyle: readMotif(style, '--skin-canvas-grid-style', GRID_STYLES, baseMotifs.gridStyle),
    cardTitleStyle: readMotif(style, '--skin-canvas-card-title-style', CARD_TITLE_STYLES, baseMotifs.cardTitleStyle),
    speedLabelStyle: readMotif(style, '--skin-canvas-speed-label-style', SPEED_LABEL_STYLES, baseMotifs.speedLabelStyle),
    cardCode: readMotif(style, '--skin-canvas-card-code', CARD_CODES, baseMotifs.cardCode),
    cardTitleBg: token(baseMotifs.cardTitleBg, '--skin-canvas-card-title-bg'),
    cardTitleInk: token(baseMotifs.cardTitleInk, '--skin-canvas-card-title-ink'),
  };

  const palette: CanvasPalette = {
    mode,
    fontSans: fontToken(d.fontSans, '--skin-font-sans'),
    fontMono: fontToken(d.fontMono, '--skin-font-mono'),
    motifs,
    canvasBg: token(d.canvasBg, '--skin-canvas-bg', '--skin-surface-canvas'),

    grid: token(d.grid, '--skin-canvas-grid'),
    cardBg: token(d.cardBg, '--skin-canvas-card-bg'),
    cardBorder: token(d.cardBorder, '--skin-canvas-card-border'),
    cardPanel: token(d.cardPanel, '--skin-canvas-card-panel'),
    cardDivider: token(d.cardDivider, '--skin-canvas-card-divider'),
    text: token(d.text, '--skin-canvas-text'),
    textMuted: token(d.textMuted, '--skin-canvas-text-muted'),
    textAddress: token(d.textAddress, '--skin-canvas-text-address'),

    accent: token(d.accent, '--skin-canvas-accent'),
    guide: token(d.guide, '--skin-canvas-guide'),
    marqueeFill: token(d.marqueeFill, '--skin-canvas-marquee-fill'),
    linkDraft: token(d.linkDraft, '--skin-canvas-link-draft'),
    linkDraftDot: token(d.linkDraftDot, '--skin-canvas-link-draft-dot'),
    labelActiveStroke: token(d.labelActiveStroke, '--skin-canvas-label-active-stroke'),
    labelActiveFill: token(d.labelActiveFill, '--skin-canvas-label-active-fill'),
    labelBg: token(d.labelBg, '--skin-canvas-label-bg'),
    measure: token(d.measure, '--skin-canvas-measure'),
    measureFill: token(d.measureFill, '--skin-canvas-measure-fill'),
    handleHot: token(d.handleHot, '--skin-canvas-handle-hot'),
    handleFill: token(d.handleFill, '--skin-canvas-handle-fill'),
    handleStroke: token(d.handleStroke, '--skin-canvas-handle-stroke'),
    warning: token(d.warning, '--skin-canvas-warning'),
    danger: token(d.danger, '--skin-canvas-danger'),
    dangerInk: token(d.dangerInk, '--skin-canvas-danger-ink'),
    path: token(d.path, '--skin-canvas-path'),
    pathInk: token(d.pathInk, '--skin-canvas-path-ink'),
    cableOutline: token(d.cableOutline, '--skin-canvas-cable-outline'),
    selection: token(d.selection, '--skin-canvas-selection'),
    selectionSoft: token(d.selectionSoft, '--skin-canvas-selection-soft'),

    flowOk: token(d.flowOk, '--skin-canvas-flow-ok'),
    flowFail: token(d.flowFail, '--skin-canvas-flow-fail'),
    flowHintBg: token(d.flowHintBg, '--skin-canvas-flow-hint-bg'),
    flowHintBorder: token(d.flowHintBorder, '--skin-canvas-flow-hint-border'),
    flowHintInk: token(d.flowHintInk, '--skin-canvas-flow-hint-ink'),
    flowStop: token(d.flowStop, '--skin-canvas-flow-stop'),

    buttonHover: token(d.buttonHover, '--skin-canvas-button-hover'),
    buttonBg: token(d.buttonBg, '--skin-canvas-button-bg'),
    resizeEdge: token(d.resizeEdge, '--skin-canvas-resize-edge'),

    portLabel: token(d.portLabel, '--skin-canvas-port-label'),
    portUnlinked: token(d.portUnlinked, '--skin-canvas-port-unlinked'),
    portFill: token(d.portFill, '--skin-canvas-port-fill'),
    portGhost: token(d.portGhost, '--skin-canvas-port-ghost'),
    portGhostFill: token(d.portGhostFill, '--skin-canvas-port-ghost-fill'),

    tooltipBg: token(d.tooltipBg, '--skin-canvas-tooltip-bg'),
    tooltipBorder: token(d.tooltipBorder, '--skin-canvas-tooltip-border'),
    tooltipInk: token(d.tooltipInk, '--skin-canvas-tooltip-ink', '--skin-canvas-text'),

    rackBody: token(d.rackBody, '--skin-canvas-rack-body'),
    rackBodyHover: token(d.rackBodyHover, '--skin-canvas-rack-body-hover'),
    rackBorder: token(d.rackBorder, '--skin-canvas-rack-border'),
    rackPanelFront: token(d.rackPanelFront, '--skin-canvas-rack-panel-front'),
    rackPanelRear: token(d.rackPanelRear, '--skin-canvas-rack-panel-rear'),
    rackRail: token(d.rackRail, '--skin-canvas-rack-rail'),
    rackSlotUsed: token(d.rackSlotUsed, '--skin-canvas-rack-slot-used'),
    rackSlotEmpty: token(d.rackSlotEmpty, '--skin-canvas-rack-slot-empty'),
    rackUUsed: token(d.rackUUsed, '--skin-canvas-rack-u-used'),
    rackUEmpty: token(d.rackUEmpty, '--skin-canvas-rack-u-empty'),
    rackHeaderBg: token(d.rackHeaderBg, '--skin-canvas-rack-header-bg'),
    rackHeaderHover: token(d.rackHeaderHover, '--skin-canvas-rack-header-hover'),
    rackButtonBg: token(d.rackButtonBg, '--skin-canvas-rack-button-bg'),
    rackButtonHoverSoft: token(d.rackButtonHoverSoft, '--skin-canvas-rack-button-hover-soft'),
    rackTexture: token(d.rackTexture, '--skin-canvas-rack-texture'),
    rackTextMuted: token(d.rackTextMuted, '--skin-canvas-rack-text-muted', '--skin-canvas-text-muted'),

    faceFront: token(d.faceFront, '--skin-canvas-face-front'),
    faceRear: token(d.faceRear, '--skin-canvas-face-rear'),
    faceHot: token(d.faceHot, '--skin-canvas-face-hot'),

    signalGlow: token(d.signalGlow, '--skin-canvas-signal-glow'),
    switchWarn: token(d.switchWarn, '--skin-canvas-switch-warn'),

    device: {
      ont: token(d.device.ont, '--skin-device-ont'),
      router: token(d.device.router, '--skin-device-router'),
      switch: token(d.device.switch, '--skin-device-switch'),
      computer: token(d.device.computer, '--skin-device-computer'),
      mobile: token(d.device.mobile, '--skin-device-mobile'),
      embedded: token(d.device.embedded, '--skin-device-embedded'),
      ap: token(d.device.ap, '--skin-device-ap'),
      'base-station': token(d.device['base-station'], '--skin-device-base-station'),
      olt: token(d.device.olt, '--skin-device-olt'),
      cloud: token(d.device.cloud, '--skin-device-cloud'),
      rack: token(d.device.rack, '--skin-device-rack'),
    },
  };

  cache = { key, palette };
  return palette;
}
