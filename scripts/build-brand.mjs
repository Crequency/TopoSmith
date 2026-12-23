/**
 * 品牌产物的生成脚本（assets/brand → apps/web/public）
 *
 * 为什么要有脚本而不是"手工导出几张贴图"：
 *  1. favicon 有 5 个尺寸/格式（SVG + 16/32/180/512 PNG），手工维护必然漂移；
 *  2. 唯一的事实来源是 `assets/brand/mark.svg`（与门 Gate），派生文件全部由它渲染，
 *     16px 标签栏图标另用同目录的 `favicon-16.svg` 简化几何；改一次 mark 跑一次 `pnpm brand` 就够了；
 *  3. 社交卡（og:image）必须是无透明底的 1200×630 PNG。
 *
 * 渲染用 Playwright 的 Chromium（与本仓其它验证脚本同一套来源）：
 * SVG → PNG 只需"打开 → 元素截图"，不必引入 sharp/resvg 这类原生依赖。
 */

import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadChromium } from './playwright.mjs';
import { stripProlog } from './brand-util.mjs';

const chromium = loadChromium();

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'assets/brand');
const OUT = join(ROOT, 'apps/web/public');

/**
 * 直接拷贝的产物：[源文件, 目标文件]
 *
 * 只产出**应用真正引用到的**文件（index.html 与 manifest.webmanifest；
 * 页眉与「关于」弹窗直接引用 favicon.svg，因此 mark 只需这一份派生）。
 * 字标不从 assets/brand 复制过来 —— 没人引用的资源就是会过期的资源。
 */
const COPIES = [['mark.svg', 'favicon.svg']];

/** 需要渲染的 PNG 尺寸；src 省略时用 mark.svg，16px 用专用简化版 */
const RASTER = [
  { name: 'favicon-16.png', size: 16, src: 'favicon-16.svg' },
  { name: 'favicon-32.png', size: 32 },
  { name: 'icon-192.png', size: 192 },
  { name: 'icon-512.png', size: 512 },
  // iOS 自己会加圆角遮罩：这里用**全出血**版本，避免圆角外露出透明像素
  { name: 'apple-touch-icon.png', size: 180, bleed: true },
];

/** 社交卡（og:image / twitter:image）：1200×630，不透明 */
const SOCIAL = { svg: 'social-card.svg', name: 'og-image.png', width: 1200, height: 630 };

mkdirSync(OUT, { recursive: true });

for (const [from, to] of COPIES) {
  copyFileSync(join(SRC, from), join(OUT, to));
  // copyFileSync 连权限一起复制；源文件若是 600，产物在 HTTP 服务下可能读不到
  chmodSync(join(OUT, to), 0o644);
  console.log(`拷贝 ${from} → apps/web/public/${to}`);
}

// mark.svg 带 XML 声明与注释：内联到 HTML 里之前必须先剥掉，否则浏览器按文本处理
const markSvg = stripProlog(readFileSync(join(SRC, 'mark.svg'), 'utf8'));
// 16px 专用简化几何（与门 Gate：去细引线、加粗门体与端子）
const rasterSvgs = new Map([
  ['mark.svg', markSvg],
  ['favicon-16.svg', stripProlog(readFileSync(join(SRC, 'favicon-16.svg'), 'utf8'))],
]);
/*
 * iOS 会自己给主屏图标套圆角遮罩，所以那一张要用**全出血**版本：
 * 把纸色圆角砖换成铺满画布的纸色方块（圆角由系统再切一次，露不出透明角）。
 * 形状变了要让这里失败得响亮，别悄悄生成一张四角透明的图标。
 */
const BADGE = /<rect id="ts-badge-shape"[^>]*\/>/;
if (!BADGE.test(markSvg)) {
  throw new Error('全出血变体替换失败：mark.svg 缺少 id="ts-badge-shape" 的底砖 rect');
}
const bleedSvg = markSvg.replace(BADGE, '<rect width="64" height="64" rx="0" fill="#F3EEE1"/>');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 600, height: 600 } });

for (const { name, size, bleed, src = 'mark.svg' } of RASTER) {
  const svg = bleed ? bleedSvg : rasterSvgs.get(src);
  if (!svg) throw new Error('找不到栅格化源：' + src);
  const scaled = svg.replace(/width="64" height="64"/, `width="${size}" height="${size}"`);
  if (scaled === svg) throw new Error(src + ' 缺少 width="64" height="64" 根属性，无法缩放到 ' + size);
  const html = `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;padding:0;background:transparent}#m{width:${size}px;height:${size}px;display:block}</style>
<div id="m">${scaled}</div>`;
  await page.setContent(html);
  const buffer = await page.locator('#m').screenshot({ omitBackground: true });
  writeFileSync(join(OUT, name), buffer);
  console.log(`渲染 apps/web/public/${name} (${size}×${size}${bleed ? ' 全出血' : ''}${src === 'mark.svg' ? '' : ' · ' + src})`);
}

/* 社交卡：标了 og:image 的页面在分享时会按 1200×630 裁切，所以直接按这个尺寸出图 */
const socialSvg = stripProlog(readFileSync(join(SRC, SOCIAL.svg), 'utf8'));
const socialPage = await browser.newPage({
  viewport: { width: SOCIAL.width, height: SOCIAL.height },
  deviceScaleFactor: 1,
});
await socialPage.setContent(
  `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#F3EEE1}#s{display:block;width:${SOCIAL.width}px;height:${SOCIAL.height}px}</style><div id="s">${socialSvg}</div>`,
);
await socialPage.screenshot({ path: join(OUT, SOCIAL.name) });
chmodSync(join(OUT, SOCIAL.name), 0o644);
console.log(`渲染 apps/web/public/${SOCIAL.name} (${SOCIAL.width}×${SOCIAL.height})`);

await browser.close();
