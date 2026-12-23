/**
 * 对比度门禁（WCAG 2.x，零依赖）—— Issue #7 / PR #2 review 6486795821 第 3 条。
 *
 * 直接读取生成后的 `apps/web/src/skins/skins.css`（12 套 = 6 皮肤 × 浅/深），按组件里**真实**
 * 用到的语义类组合计算对比度；带透明度的底（如 `surface-950/40`、`primary-500/10`）会逐层
 * 合成到实际底色后再算，并输出有效的 fg / bg 十六进制值，失败时能直接定位。
 *
 * 阈值：普通文字 4.5:1；大号文字 / 纯图形（图标、选中环）3:1。
 *
 * 数据来源：
 *   · 变体与 token 由 scripts/build-skins.mjs 从 scripts/skins-data.mjs 生成到 skins.css；
 *   · B2 右栏（TEST PANEL）、A2 / B4 页签条是**区域级 token 覆盖**，矩阵页签位于右栏，
 *     所以矩阵相关对在 B2 下要按右栏区域 token 计算（脚本会解析这些区域块）。
 *   · `SKINS`（scripts/skins-data.mjs）用来核对 12 个变体一个不少。
 *
 * 说明：门禁对只包含本次可写范围（scripts / BatchMatrix.tsx）内的关键对。
 * 另有一组 advisory 对是已知的、超出本次修改范围的问题（主按钮反白字、命令面板选中行、
 * 右栏页签、surface-800 弱文字、warning-300 等）：它们会打印出来但不影响退出码。
 *
 * 用法：
 *   pnpm contrast:check
 *   node scripts/check-contrast.mjs --verbose   # 额外打印矩阵格 12 个变体的有效配色
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKINS } from './skins-data.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CSS_PATH = join(ROOT, 'apps/web/src/skins/skins.css');
const NORMAL = 4.5;
const GRAPHICAL = 3;
const VERBOSE = process.argv.includes('--verbose') || process.argv.includes('-v');

/* ────────────────────────────── CSS 解析 ────────────────────────────── */

/** `--skin-*` 自定义属性：`{ '--skin-slate-900': '#F7F2E5', ... }` */
function parseTokens(body) {
  const tokens = {};
  for (const match of body.matchAll(/(--skin-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

/** 区域级 token 覆盖的短名（与 skins.css 里的选择器对应） */
function regionName(selector) {
  if (selector.includes('[data-sidebar="right"]')) return 'right';
  if (selector.includes('[role="tablist"]')) return 'tablist';
  if (selector.includes('[data-card-header]')) return 'card-header';
  return null;
}

/**
 * 解析 skins.css：
 *   variants: `${skin}/${mode}` → { skin, mode, tokens }
 *   regions : skin → { regionName → tokens }（同名区域块合并）
 */
function parseSkinsCss(source) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const variants = new Map();
  const regions = new Map();
  for (const block of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = block[1].trim();
    if (!selector.startsWith(':root')) continue;
    const tokens = parseTokens(block[2]);
    for (const part of selector.split(',').map((piece) => piece.trim())) {
      const variant = /^:root\[data-skin="([^"]+)"\]\[data-mode="([^"]+)"\]$/.exec(part);
      if (variant) {
        variants.set(`${variant[1]}/${variant[2]}`, {
          skin: variant[1],
          mode: variant[2],
          tokens,
        });
        continue;
      }
      const region = /^:root\[data-skin="([^"]+)"\]\s+(.+)$/s.exec(part);
      if (!region) continue;
      const name = regionName(region[2]);
      if (!name) continue;
      if (!regions.has(region[1])) regions.set(region[1], new Map());
      const byName = regions.get(region[1]);
      byName.set(name, { ...(byName.get(name) ?? {}), ...tokens });
    }
  }
  return { variants, regions };
}

/* ────────────────────────────── 颜色计算 ────────────────────────────── */

/** 语义类族 → skins.css 里的色阶族（与 index.css 的 @theme 映射一致） */
const FAMILY = {
  surface: 'slate',
  ink: 'slate',
  line: 'slate',
  primary: 'sky',
  success: 'emerald',
  warning: 'amber',
  danger: 'rose',
};

/** `surface-900` / `primary-500` / `on-emphasis` / `canvas-card-bg` → CSS 变量名 */
function tokenName(ref) {
  if (ref === 'on-emphasis') return '--skin-white';
  if (ref.startsWith('canvas-')) return '--skin-' + ref;
  const cut = ref.lastIndexOf('-');
  const family = ref.slice(0, cut);
  const step = ref.slice(cut + 1);
  const mapped = FAMILY[family];
  if (!mapped || !/^\d+$/.test(step)) throw new Error(`未知的颜色引用：${ref}`);
  return `--skin-${mapped}-${step}`;
}

function hexToRgb(hex) {
  let raw = hex.replace('#', '');
  if (raw.length === 3) raw = raw.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) throw new Error(`无法解析颜色：${hex}`);
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16),
    a: 1,
  };
}

function parseColor(value) {
  if (value.startsWith('#')) return hexToRgb(value);
  const match = /^rgba?\(([^)]+)\)$/.exec(value);
  if (match) {
    const parts = match[1].split(',').map((part) => parseFloat(part.trim()));
    if (parts.length < 3 || parts.some((part) => !Number.isFinite(part))) {
      throw new Error(`无法解析颜色：${value}`);
    }
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
  }
  throw new Error(`无法解析颜色：${value}`);
}

function composite(bottom, top) {
  const alpha = Math.max(0, Math.min(1, top.a));
  return {
    r: top.r * alpha + bottom.r * (1 - alpha),
    g: top.g * alpha + bottom.g * (1 - alpha),
    b: top.b * alpha + bottom.b * (1 - alpha),
    a: 1,
  };
}

/** WCAG 2.x 相对亮度（sRGB 线性化，阈值与 build-skins.mjs 的既有实现保持一致） */
function luminance(color) {
  const channel = (value) => {
    const x = value / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function toHex(color) {
  const part = (value) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0');
  return '#' + part(color.r) + part(color.g) + part(color.b);
}

/* ────────────────────────────── 变体 / 区域取值 ────────────────────────────── */

const data = parseSkinsCss(readFileSync(CSS_PATH, 'utf8'));
const { variants, regions } = data;

/** 某个变体在指定区域上下文下的 token 表（例如 B2 的右栏、A2/B4 的页签条） */
function tokensFor(variant, contexts = []) {
  const tokens = { ...variant.tokens };
  const byRegion = regions.get(variant.skin);
  if (!byRegion) return tokens;
  for (const context of contexts) {
    const override = byRegion.get(context);
    if (override) Object.assign(tokens, override);
  }
  return tokens;
}

function resolve(variant, ref, contexts = []) {
  const name = tokenName(ref);
  const tokens = tokensFor(variant, contexts);
  if (!(name in tokens)) {
    throw new Error(`skins.css 缺少 ${name}（${variant.skin}/${variant.mode}，区域上下文：${contexts.join(',') || '无'}）`);
  }
  return parseColor(tokens[name]);
}

/**
 * 计算一个对在某个变体下的有效配色。
 * bg 是**从底到顶**的图层栈：第一层必须不透明；后续层按 alpha（token 自带 × `/NN` 修饰）合成。
 */
function evaluate(variant, pair) {
  let bg = null;
  for (const layer of pair.bg) {
    let color = resolve(variant, layer.token, layer.ctx ?? pair.ctx ?? []);
    if (layer.alpha !== undefined) color = { ...color, a: color.a * layer.alpha };
    if (!bg) {
      if (color.a < 0.999) {
        throw new Error(`底色图层 ${layer.token} 不是不透明色，无法作为合成底（${pair.name}）`);
      }
      bg = { ...color, a: 1 };
    } else {
      bg = composite(bg, color);
    }
  }
  let fg = resolve(variant, pair.fg, pair.fgCtx ?? pair.ctx ?? []);
  fg = composite(bg, fg);
  return { fg: toHex(fg), bg: toHex(bg), ratio: contrast(fg, bg) };
}

/* ────────────────────────────── 对定义 ────────────────────────────── */

const layer = (token, alpha, ctx) => ({ token, alpha, ctx });
const RIGHT = ['right'];
const TAB = ['right', 'tablist'];
/** 矩阵格所在的容器底：右侧栏 `surface-900` 上叠 `surface-950/40`（B2 按右栏 TEST PANEL） */
const MATRIX_BASE = [layer('surface-900', undefined, RIGHT), layer('surface-950', 0.4, RIGHT)];
const on = (fg, bg, extra = {}) => ({ fg, bg: bg.map((item) => (typeof item === 'string' ? layer(item) : item)), ...extra });

/** 门禁对：任一不达标即非零退出。 */
const GATING = [
  /* 文字 / 表面：正文与弱文字在画布底（surface-950）和面板（surface-900）上 */
  ...['ink-100', 'ink-200', 'ink-300', 'ink-400', 'ink-500', 'ink-600'].flatMap((fg) => [
    { group: '文字 / 表面', name: `${fg} on surface-950`, ...on(fg, ['surface-950']) },
    { group: '文字 / 表面', name: `${fg} on surface-900`, ...on(fg, ['surface-900']) },
  ]),
  /* 抬升面（按钮 / Kbd / 角标）：正文与次级文字 */
  ...['ink-100', 'ink-200', 'ink-300'].map((fg) => ({
    group: '文字 / 表面',
    name: `${fg} on surface-800`,
    ...on(fg, ['surface-800']),
  })),
  /* 画布设备卡（build-skins 已做 4.5 保底，这里钉住） */
  ...['canvas-text', 'canvas-text-muted', 'canvas-text-address', 'canvas-port-label', 'canvas-port-unlinked'].map(
    (fg) => ({
      group: '画布卡片',
      name: `${fg} on canvas-card-bg`,
      ...on(fg, ['canvas-card-bg']),
    }),
  ),
  /* 语义色文字在其常规底色上 */
  { group: '语义色', name: 'primary-300 on surface-900', ...on('primary-300', ['surface-900']) },
  { group: '语义色', name: 'primary-200 on primary-500/10 over surface-900', ...on('primary-200', ['surface-900', layer('primary-500', 0.1)]) },
  { group: '语义色', name: 'primary-200 on primary-500/20 over surface-900', ...on('primary-200', ['surface-900', layer('primary-500', 0.2)]) },
  { group: '语义色', name: 'primary-400 on surface-900 (图标，3:1)', min: GRAPHICAL, ...on('primary-400', ['surface-900']) },
  { group: '语义色', name: 'success-300 on surface-900', ...on('success-300', ['surface-900']) },
  { group: '语义色', name: 'success-200 on success-500/10 over surface-900', ...on('success-200', ['surface-900', layer('success-500', 0.1)]) },
  { group: '语义色', name: 'warning-200 on surface-900', ...on('warning-200', ['surface-900']) },
  { group: '语义色', name: 'warning-200 on warning-500/10 over surface-900', ...on('warning-200', ['surface-900', layer('warning-500', 0.1)]) },
  { group: '语义色', name: 'warning-200 on warning-500/20 over surface-900', ...on('warning-200', ['surface-900', layer('warning-500', 0.2)]) },
  { group: '语义色', name: 'danger-300 on surface-900', ...on('danger-300', ['surface-900']) },
  { group: '语义色', name: 'danger-200 on danger-500/10 over surface-900', ...on('danger-200', ['surface-900', layer('danger-500', 0.1)]) },
  { group: '语义色', name: 'danger 按钮：on-emphasis on danger-600/90 over surface-900', ...on('on-emphasis', ['surface-900', layer('danger-600', 0.9)]) },
  /* 选中 / 悬停状态（上下文菜单 + 外观选择卡片）：通过的对才进门禁 */
  { group: '选中 / 悬停', name: 'primary-300 on primary-500/10 over surface-900（选中卡片）', ...on('primary-300', ['surface-900', layer('primary-500', 0.1)]) },
  { group: '选中 / 悬停', name: 'primary-100 on primary-500/15 over surface-900（hover）', ...on('primary-100', ['surface-900', layer('primary-500', 0.15)]) },
  { group: '选中 / 悬停', name: 'primary-100 on primary-500/20 over surface-900（focus）', ...on('primary-100', ['surface-900', layer('primary-500', 0.2)]) },
  /* 矩阵页（右栏页签；B2 下按右栏 TEST PANEL 的深色 token） */
  { group: '矩阵页', name: '矩阵摘要：ink-300 on surface-950/40 over surface-900', ctx: RIGHT, ...on('ink-300', MATRIX_BASE) },
  { group: '矩阵页', name: '矩阵行标：ink-400 on surface-950/40 over surface-900', ctx: RIGHT, ...on('ink-400', MATRIX_BASE) },
  { group: '矩阵页', name: '矩阵注释：ink-500 on surface-950/40 over surface-900', ctx: RIGHT, ...on('ink-500', MATRIX_BASE) },
  /*
   * 矩阵格：原实现是 success-950 on success-500/75、danger-50 on danger-500/80（都叠在
   * surface-950/40 over surface-900 上），12 个变体里最低约 3.99:1 / 3.77:1（8px 小字，需 4.5:1）。
   * BatchMatrix.tsx 已改为实色底 + 高对比文字：成功格 success-900 底 + success-200 字、
   * 失败格 danger-800 底 + danger-50 字，hover 反色；下面对应钉住这些新组合。
   */
  {
    group: '矩阵格',
    name: '成功格：success-200 on success-900（底：surface-950/40 over surface-900）',
    ...on('success-200', [...MATRIX_BASE, layer('success-900', undefined, RIGHT)], { fgCtx: RIGHT }),
  },
  {
    group: '矩阵格',
    name: '成功格 hover：success-900 on success-200（底：surface-950/40 over surface-900）',
    ...on('success-900', [...MATRIX_BASE, layer('success-200', undefined, RIGHT)], { fgCtx: RIGHT }),
  },
  {
    group: '矩阵格',
    name: '失败格：danger-50 on danger-800（底：surface-950/40 over surface-900）',
    ...on('danger-50', [...MATRIX_BASE, layer('danger-800', undefined, RIGHT)], { fgCtx: RIGHT }),
  },
  {
    group: '矩阵格',
    name: '失败格 hover：danger-800 on danger-50（底：surface-950/40 over surface-900）',
    ...on('danger-800', [...MATRIX_BASE, layer('danger-50', undefined, RIGHT)], { fgCtx: RIGHT }),
  },
  {
    group: '矩阵格',
    name: '失败图例：danger-50 on danger-800 over surface-900',
    ...on('danger-50', [layer('surface-900', undefined, RIGHT), layer('danger-800', undefined, RIGHT)], { fgCtx: RIGHT }),
  },
  {
    group: '矩阵格',
    name: '选中环：primary-300 vs surface-950/40 over surface-900 (3:1)',
    min: GRAPHICAL,
    ctx: RIGHT,
    ...on('primary-300', MATRIX_BASE),
  },
];

/**
 * advisory：已知会失败、但修复落在本次写范围之外（ui.tsx / SidebarTabs.tsx / 组件或 token）的对。
 * 只提示、不阻塞；等后续任务决定是改 token 还是改组件。
 */
const ADVISORY = [
  /* 反白字落在高亮的主色 / 危险色上：暗色皮肤里 600/500 太亮 */
  { group: '主按钮', name: '主按钮：on-emphasis on primary-600', ...on('on-emphasis', ['primary-600']) },
  { group: '主按钮', name: '主按钮 hover：on-emphasis on primary-500', ...on('on-emphasis', ['primary-500']) },
  { group: '命令面板', name: '选中行：on-emphasis on primary-500', ...on('on-emphasis', ['primary-500']) },
  { group: '危险按钮', name: '危险按钮 hover：on-emphasis on danger-500', ...on('on-emphasis', ['danger-500']) },
  { group: '装饰', name: 'A1 朱批角标：on-emphasis on danger-500', ...on('on-emphasis', ['danger-500']) },
  /* 右栏页签条：A2 用深色条 + 暗色 slate-400 的未选中文字；B4 浅色选中字在深蓝条上 */
  {
    group: '页签',
    name: '选中页签：primary-300 on surface-900/80 over surface-900',
    fg: 'primary-300',
    fgCtx: TAB,
    bg: [layer('surface-900', undefined, RIGHT), layer('surface-900', 0.8, TAB)],
  },
  {
    group: '页签',
    name: '未选中页签：ink-400 on surface-900/80 over surface-900',
    fg: 'ink-400',
    fgCtx: TAB,
    bg: [layer('surface-900', undefined, RIGHT), layer('surface-900', 0.8, TAB)],
  },
  /* surface-800 上的弱文字（设置弹窗「默认」徽标、检查器/节点树小徽标、外观未选卡片） */
  { group: '抬升面弱文字', name: 'ink-400 on surface-800', ...on('ink-400', ['surface-800']) },
  { group: '抬升面弱文字', name: 'ink-500 on surface-800', ...on('ink-500', ['surface-800']) },
  /* warning-300 文字（诊断页警示条、预设弹窗等） */
  { group: '警告文字', name: 'warning-300 on surface-900', ...on('warning-300', ['surface-900']) },
  { group: '警告文字', name: 'warning-300 on warning-500/10 over surface-900', ...on('warning-300', ['surface-900', layer('warning-500', 0.1)]) },
  /* About 链接用 primary-400 当正文；4.5 门槛下暗色 C1 / 浅色 B1 不达标 */
  { group: '链接文字', name: 'primary-400 on surface-900（作为链接正文，4.5:1）', ...on('primary-400', ['surface-900']) },
];

/* ────────────────────────────── 执行 ────────────────────────────── */

let errors = 0;
const fail = (message) => {
  errors += 1;
  console.error(message);
};

/* 期望的 12 个变体（6 皮肤 × 浅/深）与区域覆盖一个不能少 */
const expectedVariants = [];
for (const skin of SKINS) for (const mode of ['light', 'dark']) expectedVariants.push(`${skin.id}/${mode}`);
for (const key of expectedVariants) {
  if (!variants.has(key)) fail(`contrast-check: skins.css 缺少变体 ${key}（先跑 pnpm skins？）`);
}
for (const key of variants.keys()) {
  if (!expectedVariants.includes(key)) console.warn(`contrast-check: 提示：skins.css 多出未登记的变体 ${key}`);
}
const requiredRegions = {
  'b2-rackface': ['right'],
  'a2-swiss': ['tablist'],
  'b4-blueprint': ['tablist', 'card-header'],
};
for (const [skin, names] of Object.entries(requiredRegions)) {
  for (const name of names) {
    if (!regions.get(skin)?.has(name)) {
      fail(`contrast-check: skins.css 缺少区域覆盖 ${skin} → ${name}（矩阵 / 页签按区域 token 计算会失真）`);
    }
  }
}

const variantList = expectedVariants.map((key) => ({ key, ...variants.get(key) })).filter((v) => v.tokens);
if (variantList.length === 0 || errors > 0) {
  console.error('contrast-check: 失败——无法在 skins.css 中解析出完整的 12 套变体。');
  process.exit(1);
}

const results = [];
const failures = [];
const advisories = [];

for (const pair of GATING) {
  const min = pair.min ?? NORMAL;
  let worst = null;
  for (const variant of variantList) {
    let result;
    try {
      result = evaluate(variant, pair);
    } catch (error) {
      fail(`contrast-check: ${pair.name} → ${variant.key}: ${error.message}`);
      continue;
    }
    results.push({ pair, variant: variant.key, ...result });
    if (!worst || result.ratio < worst.ratio) worst = { variant: variant.key, ...result };
    if (result.ratio < min) {
      failures.push({ pair, variant: variant.key, min, ...result });
    }
  }
  pair.worst = worst;
}

for (const pair of ADVISORY) {
  const min = pair.min ?? NORMAL;
  const below = [];
  let worst = null;
  for (const variant of variantList) {
    let result;
    try {
      result = evaluate(variant, pair);
    } catch (error) {
      fail(`contrast-check: ${pair.name} → ${variant.key}: ${error.message}`);
      continue;
    }
    if (!worst || result.ratio < worst.ratio) worst = { variant: variant.key, ...result };
    if (result.ratio < min) below.push({ variant: variant.key, ...result });
  }
  pair.worst = worst;
  if (below.length > 0) advisories.push({ pair, min, below });
}

const format = (ratio) => `${ratio.toFixed(2)}:1`;
console.log(`contrast-check: 读取 apps/web/src/skins/skins.css（${variantList.length} 个变体 = 6 皮肤 × 浅/深）`);
console.log(`门禁对 ${GATING.length} 个 · 每对 ${variantList.length} 个变体 · 阈值：正文 ${NORMAL}:1 / 图形 ${GRAPHICAL}:1`);

/* 矩阵格 / 选中环：始终打印有效配色（最弱变体；--verbose 打印全部 12 个） */
const matrixPairs = GATING.filter((pair) => pair.group === '矩阵格');
if (matrixPairs.length > 0) {
  console.log('');
  console.log('矩阵格 / 选中环的有效配色（fg on bg，含透明度与区域 token 合成）：');
  for (const pair of matrixPairs) {
    const min = pair.min ?? NORMAL;
    if (VERBOSE) {
      for (const variant of variantList) {
        const result = results.find((item) => item.pair === pair && item.variant === variant.key);
        if (!result) continue;
        console.log(
          `  ${result.ratio >= min ? '✓' : '✗'} ${format(result.ratio).padStart(8)}  ${variant.key.padEnd(22)} ${pair.name}  fg ${result.fg} on bg ${result.bg}`,
        );
      }
    } else if (pair.worst) {
      const flag = pair.worst.ratio >= min ? '✓' : '✗';
      console.log(
        `  ${flag} 最弱 ${format(pair.worst.ratio).padStart(8)}  ${pair.worst.variant.padEnd(22)} ${pair.name}  fg ${pair.worst.fg} on bg ${pair.worst.bg}`,
      );
    }
  }
}

/* 最弱的 8 个门禁对 */
const weakest = [...GATING]
  .filter((pair) => pair.worst)
  .sort((a, b) => a.worst.ratio - b.worst.ratio)
  .slice(0, 8);
console.log('');
console.log('门禁对里最弱的 8 项：');
for (const pair of weakest) {
  const min = pair.min ?? NORMAL;
  console.log(
    `  ${pair.worst.ratio >= min ? '✓' : '✗'} ${format(pair.worst.ratio).padStart(8)}  ${pair.worst.variant.padEnd(22)} ${pair.name}`,
  );
}

if (failures.length > 0) {
  console.error('');
  console.error(`contrast-check: 失败，${failures.length} 次比较低于阈值：`);
  for (const failure of failures.sort((a, b) => a.ratio - b.ratio)) {
    console.error(
      `  ✗ ${failure.variant} · ${failure.pair.name} → ${format(failure.ratio)} < ${failure.min}:1（fg ${failure.fg} on bg ${failure.bg}）`,
    );
  }
}

if (advisories.length > 0) {
  console.warn('');
  console.warn(
    `contrast-check: 提示（advisory，非阻塞，共 ${advisories.length} 类 / ${advisories.reduce((sum, item) => sum + item.below.length, 0)} 次比较）—— 这些对低于阈值，但修复落在本次写范围之外：`,
  );
  for (const { pair, min, below } of advisories.sort((a, b) => a.pair.worst.ratio - b.pair.worst.ratio)) {
    const worst = pair.worst;
    console.warn(
      `  ! ${format(worst.ratio).padStart(8)} < ${min}:1  ${worst.variant.padEnd(22)} ${pair.name}  fg ${worst.fg} on bg ${worst.bg}（${below.length}/${variantList.length} 个变体不达标）`,
    );
    if (VERBOSE) {
      for (const item of below.sort((a, b) => a.ratio - b.ratio)) {
        console.warn(`      ${item.variant.padEnd(22)} ${format(item.ratio).padStart(8)}  fg ${item.fg} on bg ${item.bg}`);
      }
    }
  }
  console.warn('  说明：advisory 不参与退出码；需要修复时请另开任务（涉及 ui.tsx / SidebarTabs.tsx / token 生成器）。');
}

if (errors === 0 && failures.length === 0) {
  const total = results.length;
  console.log('');
  console.log(`contrast-check: 通过（${GATING.length} 个门禁对 × ${variantList.length} 个变体 = ${total} 次比较全部 ≥ 阈值）`);
  process.exit(0);
}
console.error('');
console.error(`contrast-check: 失败（${failures.length} 次比较不达标 / ${errors} 个结构错误）。`);
process.exit(1);
