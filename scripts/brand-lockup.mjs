/**
 * 生成横版字标（assets/brand/logo-on-*.svg）—— 与门 Gate 定稿版式
 *
 * 为什么是脚本：
 *  1. 图形标识必须与 mark.svg 同源，手抄几何迟早漂移；
 *  2. 字标已轮廓化（不依赖客户端字体），路径数据在 wordmark-paths.json；
 *  3. 深 / 浅两套只差颜色，两处各写一份就会有一处忘记改；
 *     版式固定为 Gate 定稿规格（468×128：符号 96 + 字标 64 + 校准线 + 中文副标）。
 *
 * 运行：node scripts/brand-lockup.mjs（或 pnpm brand:lockup）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GATE, readMarkInner, ruler, tagline, wordmark } from './brand-util.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = join(ROOT, 'assets/brand');

const paths = JSON.parse(readFileSync(join(BRAND, 'wordmark-paths.json'), 'utf8'));
const inner = readMarkInner(join(BRAND, 'mark.svg'));

/* 版式（改这里，不要改输出文件；与 Gate 定稿的横版字标一致） */
const VB_W = 468;
const VB_H = 128;
const MARK_X = 8;
const MARK_Y = 16;
const MARK_SCALE = 1.5; // 64 → 96
const WORD_X = 120;
const WORD_BASELINE = 66;
const WORD_SIZE = 64;
const RULER = { x1: 122, x2: 456, y: 88, n: 14 };
const TAG_X = 121;
const TAG_BASELINE = 108;
const TAG_SCALE = 1.3;

function header(desc) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!--',
    '  TopoSmith 标准字标（横版组合）—— 与门 Gate · ' + desc,
    '',
    '  几何来源：',
    '    · 图形标识与 assets/brand/mark.svg 同源（Mark = 纸色底砖 + 墨色与门 + 朱红输出节点），',
    '      此处按 96/64 内联；改 mark.svg 后重跑 pnpm brand:lockup，不要手改本文件。',
    '    · 字标已轮廓化：字形来自 Inter Bold（SIL Open Font License 1.1），',
    '      副标题「拓扑匠 · 网络拓扑推演器」来自 Noto Sans CJK SC（OFL）；',
    '      路径数据在 assets/brand/wordmark-paths.json（Smith 的 i 点为朱红圆点）。',
    '    · 校准线（14 格）与中文副标是 Gate 定稿组合的系统元素，由 scripts/brand-lockup.mjs 生成。',
    '  改字号 / 字距请改 scripts/brand-lockup.mjs 里的常量并重跑。',
    '-->',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + VB_W + ' ' + VB_H + '" width="' + VB_W + '" height="' + VB_H + '"',
    '     role="img" aria-label="TopoSmith 与门 Gate · 拓扑匠 — 网络拓扑推演器">',
    '<title>TopoSmith · 与门 Gate</title>',
    '',
  ].join('\n');
}

function build(desc, colors) {
  return (
    header(desc) +
    '  <g transform="translate(' + MARK_X + ' ' + MARK_Y + ') scale(' + MARK_SCALE + ')">\n' +
    inner +
    '  </g>\n' +
    '  ' + wordmark(paths, WORD_X, WORD_BASELINE, WORD_SIZE, colors.topo, colors.smith) + '\n' +
    '  ' + ruler(RULER.x1, RULER.y, RULER.x2, colors.rule, RULER.n, 3, 1.2) + '\n' +
    '  ' + tagline(paths, TAG_X, TAG_BASELINE, TAG_SCALE, colors.taglineName, colors.taglineRest) + '\n' +
    '</svg>\n'
  );
}

const LIGHT = {
  topo: GATE.ink,
  smith: GATE.smithLight,
  taglineName: GATE.ink,
  taglineRest: GATE.graphite,
  rule: GATE.ruleLight,
};
const DARK = {
  topo: GATE.paper,
  smith: GATE.smithDark,
  taglineName: GATE.paper,
  taglineRest: GATE.subDark,
  rule: GATE.ruleDark,
};

writeFileSync(join(BRAND, 'logo-on-dark.svg'), build('深色背景版本（底砖保持纸色；字标 / 副标用纸色与深底专用色）', DARK));
writeFileSync(join(BRAND, 'logo-on-light.svg'), build('浅色背景版本（字标 / 副标用墨色与浅底专用色）', LIGHT));
console.log('生成 assets/brand/logo-on-dark.svg、logo-on-light.svg');
