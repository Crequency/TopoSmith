/**
 * 生成社交分享卡（assets/brand/social-card.svg，1200×630）—— 与门 Gate 定稿版式
 *
 * 为什么用脚本：卡片上的标识、字标、副标与文案都必须与品牌资产同源，手抄一遍就会漂移。
 * 版式与 logo/final 的 Gate 社交卡一致：纸底 / 墨字 / 朱红，左字右标；
 * 所有文字（含标题）都是轮廓化路径，不依赖环境字体、没有 <text> / 外链 / 渐变。
 * 标题轮廓数据在 assets/brand/social-text-paths.json（Noto Sans SC，OFL-1.1）。
 *
 * 运行：node scripts/brand-social.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GATE, readMarkInner, ruler, tagline, wordmark } from './brand-util.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = join(ROOT, 'assets/brand');

const paths = JSON.parse(readFileSync(join(BRAND, 'wordmark-paths.json'), 'utf8'));
const text = JSON.parse(readFileSync(join(BRAND, 'social-text-paths.json'), 'utf8'));
const inner = readMarkInner(join(BRAND, 'mark.svg'));

const W = 1200;
const H = 630;

const t = (key, x, y, size, fill) => {
  const run = text[key];
  if (!run) throw new Error('social-text-paths.json 缺少文案路径：' + key);
  const s = size / 100;
  return '<path d="' + run.d + '" fill="' + fill + '" transform="translate(' + x + ' ' + y + ') scale(' + s + ')"/>';
};

const markAt = (x, y, s) => '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' + inner + '</g>';

/* 版式常量（与 Gate 定稿的 svgSocial 一致） */
const HX = 84;
const HEAD_SIZE = 60;
const r1 = text['900|1.0|每一跳都给出'].advance * (HEAD_SIZE / 100);
const r2 = text['900|1.0|证据链'].advance * (HEAD_SIZE / 100);
const urlRun = text['500|0.8|crequency.github.io/TopoSmith'];
if (!urlRun) throw new Error('social-text-paths.json 缺少仓库 URL 路径');

const parts = [
  // 纸底与图框
  '<rect width="' + W + '" height="' + H + '" fill="' + GATE.paper + '"/>',
  '<rect x="32" y="32" width="1136" height="566" fill="none" stroke="' + GATE.ruleLight + '" stroke-width="1.5"/>',
  // 四角裁切线
  '<path d="M32 56 V32 H56 M1144 32 H1168 V56 M1168 574 V598 H1144 M56 598 H32 V574" fill="none" stroke="' + GATE.ink + '" stroke-width="2"/>',
  // 左上：完整横版字标（次级缩小）
  '<g transform="translate(58 52) scale(1.12)">' +
    '<g transform="translate(8 16) scale(1.5)">' + inner + '</g>' +
    wordmark(paths, 120, 66, 64, GATE.ink, GATE.smithLight) +
    ruler(122, 88, 456, GATE.ruleLight, 14, 3, 1.2) +
    tagline(paths, 121, 108, 1.3, GATE.ink, GATE.graphite) +
    '</g>',
  // 右侧大标记
  markAt(872, 98, 3.5),
  // 右侧：校准线与一句证据链说明
  ruler(872, 356, 1096, GATE.ruleLight, 14, 3, 1.2),
  '<rect x="872" y="370" width="34" height="4" fill="' + GATE.vermilion + '"/>',
  t('500|1.2|证据链 · 每一步可复核', 872, 402, 18, GATE.graphite),
  // 主标题
  t('900|1.0|通不通，走哪条路，', HX, 330, HEAD_SIZE, GATE.ink),
  t('900|1.0|每一跳都给出', HX, 410, HEAD_SIZE, GATE.ink),
  t('900|1.0|证据链', HX + r1, 410, HEAD_SIZE, GATE.vermilion),
  t('900|1.0|。', HX + r1 + r2, 410, HEAD_SIZE, GATE.ink),
  // 副文案
  t('500|1.6|画拓扑 · 推断连通性 · 看证据链', HX, 472, 24, GATE.graphite),
  // 底部校准线与页脚
  ruler(84, 548, 1116, GATE.ruleLight, 43, 3, 1.2),
  t('500|1.2|拓扑匠 · 网络拓扑推演器', 84, 584, 16, GATE.graphite),
  '<g transform="translate(1116 584) translate(-' + (urlRun.advance * 0.16).toFixed(2) + ' 0)">' +
    t('500|0.8|crequency.github.io/TopoSmith', 0, 0, 16, GATE.graphite) + '</g>',
];

const svg =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<!--\n' +
  '  TopoSmith 社交分享卡（1200×630，Open Graph / Twitter Card 用）—— 与门 Gate\n' +
  '\n' +
  '  纸底 / 墨字 / 朱红；左字右标；标题为「通不通，走哪条路，每一跳都给出证据链。」。\n' +
  '  文字全部轮廓化（无 <text>、无 font-family、无外链）；图案与字标分别同源 mark.svg / wordmark-paths.json。\n' +
  '  由 scripts/brand-social.mjs 生成，不要手改。\n' +
  '-->\n' +
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '"\n' +
  '     role="img" aria-label="TopoSmith 与门 Gate 社交卡">\n' +
  '<title>TopoSmith · 与门 Gate</title>\n' +
  parts.join('\n') + '\n' +
  '</svg>\n';

writeFileSync(join(BRAND, 'social-card.svg'), svg);
console.log('生成 assets/brand/social-card.svg');
