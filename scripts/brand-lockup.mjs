/**
 * 生成横版字标（assets/brand/logo-on-*.svg）
 *
 * 为什么是脚本：
 *  1. 图形标识必须与 mark.svg 同源，手抄几何迟早漂移；
 *  2. 字标已轮廓化（不依赖客户端字体），路径数据在 wordmark-paths.json；
 *  3. 深 / 浅两套只差颜色，两处各写一份就会有一处忘记改。
 *
 * 运行：node scripts/brand-lockup.mjs（或 pnpm brand:lockup）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readMarkInner } from './brand-util.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = join(ROOT, 'assets/brand');

const paths = JSON.parse(readFileSync(join(BRAND, 'wordmark-paths.json'), 'utf8'));
const inner = readMarkInner(join(BRAND, 'mark.svg'));

/* 版式（改这里，不要改输出文件） */
const MARK_SIZE = 96;
const MARK_X = 8;
const MARK_Y = 16;
const WORD_X = MARK_X + MARK_SIZE + 22;
const WORD_BASELINE = 68;
const WORD_SCALE = 0.62;
const TAG_X = WORD_X + 2;
const TAG_BASELINE = 99;
const TAG_SCALE = 1.25;
const VB_W = 468;

function header(desc) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!--',
    '  TopoSmith 标准字标（横版组合）—— ' + desc,
    '',
    '  几何来源：',
    '    · 图形标识与 assets/brand/mark.svg 同源（Mark = Fanout 圆角砖），此处按 96/64 内联；',
    '      改 mark.svg 后重跑 pnpm brand:lockup，不要手改本文件。',
    '    · 字标已轮廓化：字形来自 Inter Bold（SIL Open Font License 1.1），',
    '      副标题「拓扑匠 · 网络拓扑推演器」来自 Noto Sans CJK SC（OFL）；',
    '      路径数据在 assets/brand/wordmark-paths.json。',
    '  改字号 / 字距请改 scripts/brand-lockup.mjs 里的常量并重跑。',
    '-->',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + VB_W + ' 128" width="' + VB_W + '" height="128"',
    '     role="img" aria-label="TopoSmith 拓扑匠 — 浏览器内的网络拓扑推演器">',
    '',
  ].join('\n');
}

function build(desc, topoColor, smithColor, tagColor) {
  return (
    header(desc) +
    '  <g transform="translate(' + MARK_X + ' ' + MARK_Y + ') scale(' + MARK_SIZE / 64 + ')">\n' +
    inner +
    '  </g>\n' +
    '  <g transform="translate(' + WORD_X + ' ' + WORD_BASELINE + ') scale(' + WORD_SCALE + ')" fill-rule="evenodd">\n' +
    '    <path fill="' + topoColor + '" d="' + paths.wordmark.topo + '"/>\n' +
    '    <path fill="' + smithColor + '" d="' + paths.wordmark.smith + '"/>\n' +
    '  </g>\n' +
    '  <g transform="translate(' + TAG_X + ' ' + TAG_BASELINE + ') scale(' + TAG_SCALE + ')" fill="' + tagColor + '">\n' +
    '    <path d="' + paths.tagline.first + '"/>\n' +
    '    <path d="' + paths.tagline.rest + '"/>\n' +
    '  </g>\n</svg>\n'
  );
}

writeFileSync(join(BRAND, 'logo-on-dark.svg'), build('深色背景版本（字为浅色）', '#f8fafc', '#22d3ee', '#94a3b8'));
writeFileSync(join(BRAND, 'logo-on-light.svg'), build('浅色背景版本（字为深色）', '#0f172a', '#0e7490', '#475569'));
console.log('生成 assets/brand/logo-on-dark.svg、logo-on-light.svg');