/**
 * 品牌几何的取用助手
 *
 * mark.svg 带 XML 声明与注释，直接按第一个 '>' 切会切错（会把整个 <svg> 元素留下，
 * 造成嵌套 svg 与不合法的 XML）。这里统一做两件事：
 *   1. 去掉 XML 声明与注释；
 *   2. 只取根 <svg> 内部的子元素（不含外层 <svg> 标签本身）。
 * 字标 / 社交卡 / 其它派生资源都必须走这里 —— 一处切错会让生成的 SVG 直接解析失败。
 */
import { readFileSync } from 'node:fs';

/** 去掉 XML 声明与注释 */
export function stripProlog(svg) {
  return svg
    .replace(/<\?xml[^>]*\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
}

/** 取根 <svg> 的内部内容（子元素），用于内联到别的 SVG 里 */
export function readMarkInner(file) {
  const svg = stripProlog(readFileSync(file, 'utf8'));
  const open = svg.indexOf('<svg');
  const openEnd = svg.indexOf('>', open);
  const close = svg.lastIndexOf('</svg>');
  if (open < 0 || openEnd < 0 || close < 0) throw new Error('mark svg 结构不符合预期：' + file);
  return svg.slice(openEnd + 1, close);
}
