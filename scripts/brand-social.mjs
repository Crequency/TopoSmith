/**
 * 生成社交分享卡（assets/brand/social-card.svg，1200×630）
 *
 * 为什么用脚本：卡片上的标识与字标必须与 mark.svg / wordmark-paths.json 同源，
 * 手抄一遍就会漂移；也不引入 headless 渲染依赖 —— SVG 本身就是 OG 图可用格式。
 *
 * 运行：node scripts/brand-social.mjs（或 pnpm brand:social）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readMarkInner } from './brand-util.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = join(ROOT, 'assets/brand');

const paths = JSON.parse(readFileSync(join(BRAND, 'wordmark-paths.json'), 'utf8'));
const inner = readMarkInner(join(BRAND, 'mark.svg'));

const W = 1200;
const H = 630;
const MARK = 300;
const MX = 96;
const MY = 120;
const WX = MX + MARK + 56;
const WY = MY + 128;
const TX = WX + 4;
const TY = MY + 236;
const TS = 2.1;

const svg = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<!--',
  '  TopoSmith 社交分享卡（1200×630，Open Graph / Twitter Card 用）',
  '',
  '  由 scripts/brand-social.mjs 从 mark.svg 与 wordmark-paths.json 生成，不要手改。',
  '  标识与字标均与品牌资产同源；副标题为轮廓化路径，避免环境字体差异。',
  '-->',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '"',
  '     role="img" aria-label="TopoSmith — 浏览器内的网络拓扑绘制与连通性推演器">',
  '  <defs>',
  '    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">',
  '      <stop offset="0" stop-color="#020617"/>',
  '      <stop offset="0.55" stop-color="#0b1220"/>',
  '      <stop offset="1" stop-color="#082f49"/>',
  '    </linearGradient>',
  '    <radialGradient id="glow" cx="0.85" cy="0.15" r="0.7">',
  '      <stop offset="0" stop-color="#22d3ee" stop-opacity="0.22"/>',
  '      <stop offset="1" stop-color="#22d3ee" stop-opacity="0"/>',
  '    </radialGradient>',
  '  </defs>',
  '  <rect width="' + W + '" height="' + H + '" fill="url(#bg)"/>',
  '  <rect width="' + W + '" height="' + H + '" fill="url(#glow)"/>',
  '  <g transform="translate(' + MX + ' ' + MY + ') scale(' + MARK / 64 + ')">',
  inner,
  '  </g>',
  '  <g transform="translate(' + WX + ' ' + WY + ') scale(1)" fill-rule="evenodd">',
  '    <path fill="#f8fafc" d="' + paths.wordmark.topo + '"/>',
  '    <path fill="#22d3ee" d="' + paths.wordmark.smith + '"/>',
  '  </g>',
  '  <g transform="translate(' + TX + ' ' + TY + ') scale(' + TS + ')" fill="#94a3b8">',
  '    <path d="' + paths.tagline.first + '"/>',
  '    <path d="' + paths.tagline.rest + '"/>',
  '  </g>',
  '  <g font-family="ui-sans-serif, system-ui, sans-serif" font-size="30" fill="#e2e8f0">',
  '    <text x="' + MX + '" y="' + (H - 150) + '">通不通 · 走哪条路 · 能跑多快 · 域名怎么解析过去</text>',
  '  </g>',
  '  <g font-family="ui-sans-serif, system-ui, sans-serif" font-size="24" fill="#64748b">',
  '    <text x="' + MX + '" y="' + (H - 98) + '">浏览器内运行 · 零后端 · 确定性推演 · 每条结论都带证据链</text>',
  '  </g>',
  '  <rect x="' + MX + '" y="' + (H - 62) + '" width="76" height="4" rx="2" fill="#22d3ee"/>',
  '</svg>',
  '',
].join('\n');

writeFileSync(join(BRAND, 'social-card.svg'), svg);
console.log('生成 assets/brand/social-card.svg');