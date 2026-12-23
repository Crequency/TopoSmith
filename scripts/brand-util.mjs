/**
 * 品牌几何的取用助手（与门 Gate）
 *
 * mark.svg 带 XML 声明与注释，直接按第一个 '>' 切会切错（会把整个 <svg> 元素留下，
 * 造成嵌套 svg 与不合法的 XML）。这里统一做两件事：
 *   1. 去掉 XML 声明与注释；
 *   2. 只取根 <svg> 内部的子元素（不含外层 <svg> 标签本身），并去掉内联时不需要的
 *      <title> 与构建钩子 id（ts-badge-shape）。
 * 字标 / 社交卡 / 其它派生资源都必须走这里 —— 一处切错会让生成的 SVG 直接解析失败。
 * 字标、副标、校准线也放在这里，保证横版字标与社交卡用同一套 Gate 组合几何。
 */
import { readFileSync } from 'node:fs';

/** 与门 Gate 定稿色板（与 logo/final 的 brand.mjs 一致；无渐变 / 发光 / 阴影） */
export const GATE = {
  paper: '#F3EEE1', // 纸：底砖 / 浅底反白 / 深底字标
  ink: '#1B1A17', // 墨：浅底图形 / 字标 / 正文
  vermilion: '#D2452B', // 朱红：唯一强调色（输出节点 / i 点 / 大字号）
  graphite: '#6E675B', // 石墨：浅底副标
  deep: '#171614', // 深底
  ruleLight: '#D6D0C0', // 浅底细线 / 刻度
  ruleDark: '#3A3D42', // 深底细线 / 刻度
  smithLight: '#B5432A', // 浅底字标 "Smith"
  smithDark: '#EE7A4E', // 深底字标 "Smith"
  subDark: '#A39B8B', // 深底副标
};

/** 去掉 XML 声明与注释 */
export function stripProlog(svg) {
  return svg
    .replace(/<\?xml[^>]*\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
}

/**
 * 取根 <svg> 的内部内容（子元素），用于内联到别的 SVG 里。
 * 内联时去掉顶层 <title>（外层组合已有自己的 title）与 build-brand 的底砖钩子 id。
 */
export function readMarkInner(file) {
  const svg = stripProlog(readFileSync(file, 'utf8'));
  const open = svg.indexOf('<svg');
  const openEnd = svg.indexOf('>', open);
  const close = svg.lastIndexOf('</svg>');
  if (open < 0 || openEnd < 0 || close < 0) throw new Error('mark svg 结构不符合预期：' + file);
  return svg
    .slice(openEnd + 1, close)
    .replace(/<title>[\s\S]*?<\/title>\s*/g, '')
    .replace(/\s+id="ts-badge-shape"/g, '');
}

/* ── 与门 Gate 字标组合的共用元素 ──────────────────────────────────────────── */

/** 字标（Inter Bold 轮廓）：Topo 用主色、Smith 用深一档朱红；i 点换成朱红圆点 */
export function wordmark(paths, x, baseline, size, topo, smith) {
  const wm = paths.wordmark;
  if (!wm || !wm.idot) throw new Error('wordmark-paths.json 缺少 wordmark.idot（Smith 的朱红 i 点）');
  const s = size / 100;
  const dot = wm.idot;
  // 路径按字形分组存放（数组）；为了向后兼容也接受单个字符串。
  const ps = (arr, fill) =>
    (Array.isArray(arr) ? arr : [arr]).map((d) => '<path d="' + d + '" fill="' + fill + '"/>').join('');
  return (
    '<g transform="translate(' + x + ' ' + baseline + ') scale(' + s + ')" fill-rule="evenodd">' +
    ps(wm.topo, topo) +
    ps(wm.smith, smith) +
    '<circle cx="' + dot.cx + '" cy="' + dot.cy + '" r="' + dot.r + '" fill="' + GATE.vermilion + '"/>' +
    '</g>'
  );
}

/** 中文副标（Noto Sans CJK SC 轮廓）：前置「拓扑匠」用主色，其余用次级色 */
export function tagline(paths, x, baseline, scale, nameFill, restFill) {
  const t = paths.tagline;
  return (
    '<g transform="translate(' + x + ' ' + baseline + ') scale(' + scale + ')">' +
    '<path d="' + t.first + '" fill="' + nameFill + '"/>' +
    '<path d="' + t.rest + '" fill="' + restFill + '"/>' +
    '</g>'
  );
}

/** 校准线（细线 + 等距刻度），横向 / 竖向字标与社交卡共用的系统元素 */
export function ruler(x1, y, x2, color, n, half = 3, w = 1.2) {
  const out = [
    '<path d="M' + x1 + ' ' + y + ' H' + x2 + '" fill="none" stroke="' + color + '" stroke-width="' + w + '"/>',
  ];
  for (let i = 0; i <= n; i++) {
    const x = x1 + ((x2 - x1) * i) / n;
    out.push(
      '<path d="M' +
        x.toFixed(2) +
        ' ' +
        (y - half) +
        ' V' +
        (y + half) +
        '" fill="none" stroke="' +
        color +
        '" stroke-width="' +
        w +
        '"/>',
    );
  }
  return out.join('');
}
