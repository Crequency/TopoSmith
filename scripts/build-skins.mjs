/**
 * 生成 apps/web/src/skins/skins.css（12 套 Skin token）。
 *
 * 用法：node scripts/build-skins.mjs
 *
 * 设计数据在 scripts/skins-data.mjs；本脚本只做确定性推导：
 *  · UI 的 43 个 Tailwind 色阶 + 语义/滚动条/圆角/阴影/字体/theme-color；
 *  · Canvas 调色（--skin-canvas-* / --skin-device-*），全部为具体颜色，不用 var() 链；
 *  · 顺带检查 token 完整性并输出关键对比度最弱项（不阻塞生成）。
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEVICE_COLORS, MONO_FONT, SKINS } from './skins-data.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'apps/web/src/skins/skins.css');

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function hexToRgb(hex) {
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }) {
  const part = (value) => Math.round(clamp(value, 0, 255)).toString(16).padStart(2, '0');
  return '#' + part(r) + part(g) + part(b);
}

function rgbToHsl({ r, g, b }) {
  const r1 = r / 255;
  const g1 = g / 255;
  const b1 = b / 255;
  const max = Math.max(r1, g1, b1);
  const min = Math.min(r1, g1, b1);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r1) h = (g1 - b1) / d + (g1 < b1 ? 6 : 0);
  else if (max === g1) h = (b1 - r1) / d + 2;
  else h = (r1 - g1) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function hslToHex(h, s, l) {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 100) / 100;
  const ll = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}

function mix(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex({
    r: ca.r + (cb.r - ca.r) * t,
    g: ca.g + (cb.g - ca.g) * t,
    b: ca.b + (cb.b - ca.b) * t,
  });
}

function alpha(hex, a) {
  const { r, g, b } = hexToRgb(hex);
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + clamp(a, 0, 1).toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + ')';
}

function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const channel = (v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  return (high + 0.05) / (low + 0.05);
}

/**
 * 语义色的阶梯：暗色皮肤 50→950 由亮到暗，浅色皮肤由暗到亮（文本 50–400 变深，
 * 500/600 是强调与按钮，700/800 仍是边框；900 在浅色下取浅色边框，950 取深色）。
 * 色相固定自 base，只改 L；这样所有皮肤下“红是危险、绿是成功、黄是警告、蓝是主操作”。
 */
function semanticSteps(base, mode, family) {
  const { h, s, l } = rgbToHsl(hexToRgb(base));
  const l500 = mode === 'dark' ? clamp(l, 40, 58) : clamp(l, 34, 44);
  const steps = {};
  if (mode === 'dark') {
    steps[50] = clamp(l500 + 32, 0, 96);
    steps[100] = clamp(l500 + 28, 0, 94);
    steps[200] = clamp(l500 + 22, 0, 91);
    steps[300] = clamp(l500 + 15, 0, 86);
    steps[400] = clamp(l500 + 8, 0, 80);
    steps[500] = l500;
    steps[600] = clamp(l500 - 9, 20, 70);
    steps[700] = clamp(l500 - 18, 16, 62);
    steps[800] = clamp(l500 - 27, 12, 54);
    steps[900] = clamp(l500 - 35, 10, 46);
    steps[950] = clamp(l500 - 42, 8, 40);
  } else {
    steps[50] = clamp(l500 - 26, 8, 50);
    steps[100] = clamp(l500 - 22, 8, 52);
    steps[200] = clamp(l500 - 17, 8, 56);
    steps[300] = clamp(l500 - 12, 10, 60);
    steps[400] = clamp(l500 - 6, 12, 64);
    steps[500] = l500;
    steps[600] = clamp(l500 - 8, 10, 60);
    steps[700] = clamp(l500 - 14, 10, 56);
    steps[800] = clamp(l500 - 20, 8, 52);
    steps[900] = clamp(l500 + 22, 0, 92);
    steps[950] = clamp(l500 - 30, 8, 42);
  }
  const out = {};
  for (const [step, lightness] of Object.entries(steps)) {
    out[step] = hslToHex(h, s, lightness);
  }
  // 特例：矩阵单元格里的反色文字。rose-50 在红底上要浅、emerald-950 在绿底上要深。
  if (family === 'rose') out[50] = mode === 'dark' ? hslToHex(h, s, 94) : '#FFF1F2';
  if (family === 'emerald') out[950] = '#052E16';
  return out;
}

function ensureContrast(fg, backgrounds, toward, target) {
  let current = fg;
  for (let step = 1; step <= 20; step += 1) {
    if (backgrounds.every((bg) => contrast(current, bg) >= target)) return current;
    current = mix(fg, toward, step * 0.05);
  }
  return current;
}

function buildVariant(skin, mode, rawPalette) {
  const palette = { ...rawPalette };
  // 弱文字（slate-500/600 与画布 muted / address / port label）在每套皮肤上都至少接近 4.5:1：
  // 往 inkStrong 方向微调，而不是重新设计色相。这是 M1 的对比度保底。
  palette.inkFaint = ensureContrast(palette.inkFaint, [palette.panel, palette.bg], palette.inkStrong, 4.5);
  palette.lineStrong = ensureContrast(palette.lineStrong, [palette.panel, palette.bg], palette.inkStrong, 4.5);
  palette.inkMuted = ensureContrast(palette.inkMuted, [palette.panel, palette.bg], palette.inkStrong, 4.5);
  const sem = {
    sky: semanticSteps(palette.accent, mode, 'sky'),
    amber: semanticSteps(palette.warning, mode, 'amber'),
    emerald: semanticSteps(palette.success, mode, 'emerald'),
    rose: semanticSteps(palette.danger, mode, 'rose'),
  };
  const c = palette.canvas;
  const cardIsDark = luminance(c.cardBg) < 0.35;
  const textMuted = ensureContrast(mix(c.text, c.cardBg, 0.38), [c.cardBg], c.text, 4.5);
  const textAddress = ensureContrast(mix(c.text, c.cardBg, 0.24), [c.cardBg], c.text, 4.5);
  const portLabel = ensureContrast(mix(c.text, c.cardBg, 0.34), [c.cardBg], c.text, 4.5);
  const gridBase = mode === 'light' ? palette.inkStrong : palette.inkStrong;
  const grid = alpha(gridBase, mode === 'light' ? 0.12 : 0.1);
  const accent = sem.sky[400];
  const selection = c.selection;
  const success = sem.emerald[500];
  const danger = sem.rose[500];
  const warning = sem.amber[500];
  const flowOk = mode === 'light' ? '#0E7490' : '#22D3EE';
  const flowFail = mode === 'light' ? danger : '#F87171';
  const flowHintBg = alpha(mode === 'light' ? '#0F2F4A' : '#0C4A6E', 0.92);
  const tooltipBg = alpha(mode === 'light' ? '#1F2937' : '#020617', 0.94);
  const tooltipInk = mode === 'light' ? '#F8FAFC' : '#E2E8F0';
  const handleFill = 'rgba(15, 23, 42, 0.9)';
  const handleStroke = 'rgba(226, 232, 240, 0.9)';
  const handleHot = '#F8FAFC';
  const rackBody = mode === 'light' ? mix(c.bg, palette.inkStrong, 0.12) : mix(c.bg, '#000000', 0.35);
  const rackBodyHover = mode === 'light' ? mix(c.bg, palette.inkStrong, 0.18) : mix(c.bg, '#000000', 0.45);

  const vars = {};
  // 43 个 Tailwind 色阶
  vars['slate'] = {
    100: palette.inkStrong, 200: palette.ink, 300: palette.inkSoft, 400: palette.inkMuted,
    500: palette.inkFaint, 600: palette.lineStrong, 700: palette.line, 800: palette.raised,
    900: palette.panel, 950: palette.bg,
  };
  vars['sky'] = sem.sky;
  vars['amber'] = sem.amber;
  vars['emerald'] = sem.emerald;
  vars['rose'] = sem.rose;
  vars['white'] = { 0: '#FFFFFF' };

  const tokens = {};
  for (const [family, steps] of Object.entries(vars)) {
    if (family === 'white') {
      tokens['--skin-white'] = steps[0];
      continue;
    }
    for (const [step, value] of Object.entries(steps)) {
      tokens['--skin-' + family + '-' + step] = value;
    }
  }

  Object.assign(tokens, {
    '--skin-surface-canvas': palette.bg,
    '--skin-surface-panel': palette.panel,
    '--skin-surface-raised': palette.raised,
    '--skin-surface-tooltip': tooltipBg,
    '--skin-scrollbar-track': palette.bg,
    '--skin-scrollbar-thumb': mode === 'light' ? palette.lineStrong : palette.line,
    '--skin-scrollbar-thumb-hover': mix(mode === 'light' ? palette.lineStrong : palette.line, palette.inkStrong, 0.2),
    '--skin-scrollbar-thumb-active': sem.sky[500],
    '--skin-theme-color': palette.bg,
    '--skin-accent': sem.sky[500],
    '--skin-selection': selection,
    '--skin-radius-base': skin.radius.base,
    '--skin-radius-sm': skin.radius.sm,
    '--skin-radius-md': skin.radius.md,
    '--skin-radius-lg': skin.radius.lg,
    '--skin-radius-xl': skin.radius.xl,
    '--skin-radius-full': '9999px',
    '--skin-shadow-float': skin.shadow.float,
    '--skin-shadow-toast': skin.shadow.toast,
    '--skin-shadow-overlay': skin.shadow.overlay,
    '--skin-blur': '0px',
    '--skin-blur-sm': '0px',
    '--skin-font-sans': skin.fontSans,
    '--skin-font-mono': MONO_FONT,
  });

  const canvasTokens = {
    'bg': c.bg,
    'grid': grid,
    'card-bg': c.cardBg,
    'card-border': c.cardBorder,
    'card-panel': alpha(c.text, cardIsDark ? 0.08 : 0.06),
    'card-divider': alpha(c.text, 0.16),
    'text': c.text,
    'text-muted': textMuted,
    'text-address': textAddress,
    'accent': accent,
    'guide': alpha(accent, 0.85),
    'marquee-fill': alpha(accent, 0.12),
    'link-draft': alpha(accent, 0.9),
    'link-draft-dot': alpha(accent, 0.95),
    'label-active-stroke': alpha(accent, 0.95),
    'label-active-fill': alpha(accent, 0.18),
    'label-bg': mode === 'light' ? alpha('#FFFDF6', 0.92) : alpha(c.cardBg, 0.9),
    'measure': flowOk,
    'measure-fill': alpha(flowOk, 0.12),
    'handle-hot': handleHot,
    'handle-fill': handleFill,
    'handle-stroke': handleStroke,
    'warning': warning,
    'danger': danger,
    'danger-ink': sem.rose[300],
    'path': success,
    'path-ink': mode === 'light' ? '#FFFFFF' : '#052E16',
    'cable-outline': mode === 'light' ? alpha(palette.inkStrong, 0.8) : alpha(c.bg, 0.9),
    'selection': selection,
    'selection-soft': alpha(selection, 0.55),
    'flow-ok': flowOk,
    'flow-fail': flowFail,
    'flow-hint-bg': flowHintBg,
    'flow-hint-border': alpha(sem.sky[300], 0.5),
    'flow-hint-ink': '#BAE6FD',
    'flow-stop': alpha(flowFail, 0.9),
    'button-hover': alpha(accent, 0.3),
    'button-bg': mode === 'light' ? alpha(palette.inkStrong, 0.18) : 'rgba(51, 65, 85, 0.85)',
    'resize-edge': alpha(accent, 0.55),
    'port-label': portLabel,
    'port-unlinked': textMuted,
    'port-fill': alpha(c.cardBg, 0.55),
    'port-ghost': textAddress,
    'port-ghost-fill': alpha(c.text, 0.12),
    'tooltip-bg': tooltipBg,
    'tooltip-border': alpha('#94A3B8', 0.45),
    'tooltip-ink': tooltipInk,
    'rack-body': rackBody,
    'rack-body-hover': rackBodyHover,
    'rack-border': alpha(mode === 'light' ? palette.inkStrong : c.text, 0.28),
    'rack-panel-front': mode === 'light' ? alpha(palette.inkStrong, 0.08) : alpha('#0F172A', 0.75),
    'rack-panel-rear': mode === 'light' ? alpha(palette.inkStrong, 0.05) : alpha('#1E293B', 0.55),
    'rack-rail': mode === 'light' ? alpha(palette.inkStrong, 0.22) : alpha('#334155', 0.75),
    'rack-slot-used': alpha(accent, 0.08),
    'rack-slot-empty': alpha(mode === 'light' ? palette.inkStrong : c.text, 0.28),
    'rack-u-used': accent,
    'rack-u-empty': textMuted,
    'rack-header-bg': alpha(c.cardBg, 0.96),
    'rack-header-hover': alpha(accent, 0.25),
    'rack-button-bg': alpha(c.text, 0.15),
    'rack-button-hover-soft': alpha(accent, 0.16),
    'rack-texture': alpha(c.text, 0.12),
    'rack-text-muted': textMuted,
    'face-front': accent,
    'face-rear': warning,
    'face-hot': mode === 'light' ? palette.inkStrong : '#E0F2FE',
    'signal-glow': mode === 'light' ? palette.ink : '#FFFFFF',
    'switch-warn': warning,
  };
  for (const [name, value] of Object.entries(canvasTokens)) {
    tokens['--skin-canvas-' + name] = value;
  }
  for (const [kind, value] of Object.entries(DEVICE_COLORS)) {
    tokens['--skin-device-' + kind] = value;
  }

  return { tokens, sem, palette };
}

function block(skin, mode, tokens, indent = '') {
  const head = ':root[data-skin="' + skin.id + '"][data-mode="' + mode + '"] {';
  const lines = Object.entries(tokens).map(([key, value]) => '  ' + key + ': ' + value + ';');
  return head + '\n' + lines.join('\n') + '\n}';
}

function build() {
  const variants = [];
  for (const skin of SKINS) {
    for (const mode of ['light', 'dark']) {
      const palette = skin.modes[mode];
      const variant = buildVariant(skin, mode, palette);
      variants.push({ skin, mode, ...variant });
    }
  }

  const base = variants.find((v) => v.skin.id === 'a1-survey' && v.mode === 'light');
  const body = variants
    .map((v) => '/* ' + v.skin.label + ' · ' + (v.mode === 'light' ? '浅色' : '深色') + ' */\n' + block(v.skin, v.mode, v.tokens))
    .join('\n\n');

  /*
   * 区域材质（M2）：B2 机架面牌的右栏是独立于左栏/画布的**黑色 TEST PANEL** ——
   * 浅色模式下也保持深色面板（mockup 的关键特征）。这里利用 CSS 变量继承：
   * 在 [data-sidebar="right"] 上重新声明一套深色 ramp，右栏内所有既有 Tailwind 类
   * 自动跟随，不改组件结构、不影响左栏/画布。
   * 这是「区域级 token 覆盖」，不是每个皮肤各写一套组件。
   */
  const b2Dark = variants.find((v) => v.skin.id === 'b2-rackface' && v.mode === 'dark');
  const panelSlate = {
    100: '#F8F5EF', 200: '#EDEAE3', 300: '#D8D5CE', 400: '#B6B5B2', 500: '#A3A3A1',
    600: '#8A8C8F', 700: '#404346', 800: '#2B2E31', 900: '#1B1E21', 950: '#121416',
  };
  const panelTokens = {};
  for (const [step, value] of Object.entries(panelSlate)) panelTokens['--skin-slate-' + step] = value;
  for (const family of ['sky', 'amber', 'emerald', 'rose']) {
    for (const [key, value] of Object.entries(b2Dark.tokens)) {
      if (key.startsWith('--skin-' + family + '-')) panelTokens[key] = value;
    }
  }
  panelTokens['--skin-white'] = b2Dark.tokens['--skin-white'];
  Object.assign(panelTokens, {
    '--skin-surface-canvas': '#121416',
    '--skin-surface-panel': '#1B1E21',
    '--skin-surface-raised': '#2B2E31',
    '--skin-surface-tooltip': 'rgba(12, 14, 16, 0.94)',
    '--skin-scrollbar-track': '#121416',
    '--skin-scrollbar-thumb': '#404346',
    '--skin-scrollbar-thumb-hover': '#55585B',
    '--skin-scrollbar-thumb-active': b2Dark.tokens['--skin-sky-500'],
    '--skin-selection': b2Dark.tokens['--skin-canvas-selection'] ?? '#E8551D',
  });
  const regionCss = [
    '/* B2 机架面牌：右栏 = 黑色 TEST PANEL（浅色 / 深色模式都保持深色面板；区域级 token 覆盖） */',
    ':root[data-skin="b2-rackface"] [data-sidebar="right"] {',
    Object.entries(panelTokens).map(([key, value]) => '  ' + key + ': ' + value + ';').join('\n'),
    '}',
  ].join('\n');

  /**
   * 另两处区域材质（M2）：A2 瑞士网格的左侧页签条是黑色高对比条（选中项用黄），
   * B4 蓝图的页签 / 卡片标题条是蓝墨实底条 + 米白字。同样只覆盖区域内的 CSS 变量，
   * 不改组件结构、不影响画布/正文。
   */
  const rampTokensOf = (variant, families) => {
    const out = {};
    for (const family of families) {
      for (const [key, value] of Object.entries(variant.tokens)) {
        if (key.startsWith('--skin-' + family + '-')) out[key] = value;
      }
    }
    out['--skin-white'] = variant.tokens['--skin-white'];
    return out;
  };
  const a2Dark = variants.find((v) => v.skin.id === 'a2-swiss' && v.mode === 'dark');
  const b4Dark = variants.find((v) => v.skin.id === 'b4-blueprint' && v.mode === 'dark');
  const a2TabTokens = {
    ...rampTokensOf(a2Dark, ['slate', 'amber', 'emerald', 'rose']),
    // 页签选中态走 sky-*：在 A2 里改用黄色（与 mockup 的黄色选中页签一致）
    ...Object.fromEntries(
      Object.entries(a2Dark.tokens)
        .filter(([key]) => key.startsWith('--skin-amber-'))
        .map(([key, value]) => [key.replace('--skin-amber-', '--skin-sky-'), value]),
    ),
  };
  const a2Region = [
    '/* A2 瑞士网格：左侧页签条 = 黑色高对比条（选中项黄色） */',
    ':root[data-skin="a2-swiss"] [role="tablist"] {',
    Object.entries(a2TabTokens).map(([key, value]) => '  ' + key + ': ' + value + ';').join('\n'),
    '}',
  ].join('\n');
  const b4BarTokens = rampTokensOf(b4Dark, ['slate', 'sky', 'amber', 'emerald', 'rose']);
  const b4Region = [
    '/* B4 蓝图工作台：页签 / 卡片标题条 = 蓝墨实底条 + 米白字 */',
    ':root[data-skin="b4-blueprint"] [role="tablist"],',
    ':root[data-skin="b4-blueprint"] [data-card-header] {',
    Object.entries(b4BarTokens).map(([key, value]) => '  ' + key + ': ' + value + ';').join('\n'),
    '}',
  ].join('\n');

  const css = [
    '/*',
    ' * 由 scripts/build-skins.mjs 从 scripts/skins-data.mjs 生成 —— 不要手改。',
    ' *',
    ' * 6 种设计语言 × 浅色 / 深色 = 12 套 token。每个块只声明 CSS 自定义属性。',
    ' * :root 是 A1 测绘图的浅色兜底（未知 skin / 无 JS 时也有完整外观）。',
    ' * --skin-canvas-* 与 --skin-device-* 的值必须是具体颜色（Canvas 读取原始字符串，不解析 var() 链）。',
    ' */',
    '',
    '/* 默认兜底：A1 测绘图 · 浅色 */',
    ':root {',
    Object.entries(base.tokens).map(([key, value]) => '  ' + key + ': ' + value + ';').join('\n'),
    '}',
    '',
    body,
    '',
    regionCss,
    '',
    a2Region,
    '',
    b4Region,
    '',
  ].join('\n');

  writeFileSync(OUT, css, 'utf8');

  // 完整性：每个变体的键必须一致
  const keys = Object.keys(base.tokens).sort();
  const missing = [];
  for (const v of variants) {
    for (const key of keys) if (!(key in v.tokens)) missing.push(v.skin.id + '/' + v.mode + ': ' + key);
    for (const key of Object.keys(v.tokens)) if (!keys.includes(key)) missing.push(v.skin.id + '/' + v.mode + ': 多的 ' + key);
  }

  // 关键对比度（只报告，不阻塞；M1 之后按报告校准 token）
  const pairs = [
    ['slate-100 on slate-900', 'slate-100', 'slate-900'],
    ['slate-200 on slate-900', 'slate-200', 'slate-900'],
    ['slate-400 on slate-900', 'slate-400', 'slate-900'],
    ['slate-500 on slate-900', 'slate-500', 'slate-900'],
    ['slate-500 on slate-950', 'slate-500', 'slate-950'],
    ['slate-600 on slate-900', 'slate-600', 'slate-900'],
    ['sky-300 on slate-900', 'sky-300', 'slate-900'],
    ['rose-300 on slate-900', 'rose-300', 'slate-900'],
    ['amber-200 on slate-900', 'amber-200', 'slate-900'],
    ['emerald-300 on slate-900', 'emerald-300', 'slate-900'],
    ['canvas text on card', 'canvas-text', 'canvas-card-bg'],
    ['canvas muted on card', 'canvas-text-muted', 'canvas-card-bg'],
    ['canvas grid on bg', 'canvas-grid', 'canvas-bg'],
  ];
  const report = [];
  for (const v of variants) {
    const t = v.tokens;
    for (const [label, fg, bg] of pairs) {
      const fk = '--skin-' + fg;
      const bk = '--skin-' + bg;
      if (!t[fk] || !t[bk]) continue;
      const parse = (value) => {
        const m = /^rgba?\(([^)]+)\)$/.exec(value);
        if (m) {
          const parts = m[1].split(',').map((p) => parseFloat(p));
          return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
        }
        return { ...hexToRgb(value), a: 1 };
      };
      const f = parse(t[fk]);
      const b = parse(t[bk]);
      if (f.a < 0.99) continue;
      const fgHex = rgbToHex(f);
      const bgHex = rgbToHex(b);
      report.push({ variant: v.skin.id + '/' + v.mode, label, ratio: +contrast(fgHex, bgHex).toFixed(2) });
    }
  }
  report.sort((a, b) => a.ratio - b.ratio);

  console.log('写出 ' + OUT);
  console.log('变体：' + variants.length + '（每个 ' + keys.length + ' 个 token）');
  if (missing.length) {
    console.error('缺失/多余：');
    for (const m of missing) console.error('  ' + m);
    process.exitCode = 1;
  }
  console.log('关键对比度最弱 15 项：');
  for (const r of report.slice(0, 15)) console.log('  ' + r.ratio.toFixed(2) + ':1  ' + r.variant + ' · ' + r.label);
}

build();
