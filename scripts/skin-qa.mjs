/**
 * 皮肤浏览器 QA 门禁（Issue #7 / PR #2 review 6486795821 第 4 条）
 *
 * 在真实 Chromium 里跑 `pnpm dev` 的开发服务（需要 DEV 模式暴露的 `window.__toposmith`）：
 *   1. 6 皮肤 × 浅/深 × 2 场景（office + 810 台 IDC 低缩放）= 24 张 1600×1000 截图，输出到
 *      `<out>/<skin>-<mode>-<scene>.png`（默认 artifacts/skin-qa）；
 *   2. 每个变体通过 `window.__toposmith.setAppearance()` 切换，核对 DOM dataset、theme-color、
 *      `--skin-surface-canvas` 与皮肤 token 一致，且不改动 world 引用；
 *   3. 跨 12 个变体比较关键几何 / 命中探针（deviceCardRect、portGlyphCenter、cablePointAt、
 *      cableLabelCenter、labelProjection、coverageGeometry/Handle、contentBounds），要求逐项一致；
 *      office 上再用真实鼠标点击验证设备与端口的命中；
 *   4. 烟测左栏 3 页签 / 右栏 5 页签、矩阵页签切换与面板渲染、命令面板打开与 37 条命令；
 *   5. 全程收集 console error / pageerror，要求 0 条。
 *
 * 任意检查失败 / 截图缺失 / 有控制台错误 → 退出码非 0。
 *
 * 用法：
 *   pnpm skin:qa
 *   pnpm skin:qa -- --base-url http://127.0.0.1:4173 --out artifacts/skin-qa
 *
 * 中文截图需要字体：若本机没有中文字体，请设置 FONTCONFIG_FILE（见 scripts/playwright.mjs 的提示）。
 */

import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cjkFontHint, loadChromium } from './playwright.mjs';
import { SKINS } from './skins-data.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VIEWPORT = { width: 1600, height: 1000 };
const SCENES = [
  { key: 'office', label: '小微企业办公网', minDevices: 10, minLinks: 10 },
  { key: 'idc', label: '中型托管 IDC', minDevices: 800, minLinks: 500 },
];
const SKIN_IDS = SKINS.map((skin) => skin.id);
const MODES = ['light', 'dark'];
const VARIANTS = SKIN_IDS.flatMap((skin) => MODES.map((mode) => ({ skin, mode })));
const EXPECTED_SHOTS = VARIANTS.length * SCENES.length;

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const baseUrl = arg('base-url', 'http://127.0.0.1:31006/');
const outDir = resolve(ROOT, arg('out', 'artifacts/skin-qa'));
const outLabel = relative(ROOT, outDir).startsWith('..') ? outDir : relative(ROOT, outDir);
const verbose = process.argv.includes('--verbose');

/* ────────────────────────────── 主题期望值（从生成的 skins.css 读） ────────────────────────────── */

function readThemeExpectations() {
  const source = readFileSync(join(ROOT, 'apps/web/src/skins/skins.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const map = new Map();
  for (const match of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = match[1].trim();
    const variant = /^:root\[data-skin="([^"]+)"\]\[data-mode="([^"]+)"\]$/.exec(selector);
    if (!variant) continue;
    const tokens = {};
    for (const token of match[2].matchAll(/(--skin-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      tokens[token[1]] = token[2].trim();
    }
    map.set(`${variant[1]}/${variant[2]}`, {
      themeColor: tokens['--skin-theme-color'] ?? null,
      surfaceCanvas: tokens['--skin-surface-canvas'] ?? null,
    });
  }
  return map;
}

/* ────────────────────────────── 检查框架 ────────────────────────────── */

const failures = [];
const fail = (name, detail = '') => {
  failures.push({ name, detail });
  console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
};
const check = (name, ok, detail = '') => {
  if (!ok) fail(name, detail);
  return ok;
};
const eqToken = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

const waitFrames = (page, count = 2) =>
  page.evaluate(async (frames) => {
    for (let index = 0; index < frames; index += 1) {
      await new Promise((resolveFrame) => requestAnimationFrame(resolveFrame));
    }
  }, count);

/* ────────────────────────────── 几何快照 / 不变式 ────────────────────────────── */

/** 在页面里采集几何探针。大场景（IDC）只采样端口 / 链路，设备矩形与覆盖仍全量。 */
function readGeometry(page) {
  return page.evaluate(() => {
    const api = window.__toposmith;
    const state = api.getState();
    const devices = state.scenario.devices;
    const links = state.world.links.map((link) => link.id);
    const large = devices.length > 100;
    const pickEven = (items, max) => {
      if (items.length <= max) return [...items];
      const out = [];
      const last = items.length - 1;
      for (let index = 0; index < max; index += 1) {
        out.push(items[Math.round((index * last) / (max - 1))]);
      }
      return [...new Set(out)];
    };
    const portDeviceIds = large ? pickEven(devices.map((device) => device.id), 48) : devices.map((device) => device.id);
    const byId = new Map(devices.map((device) => [device.id, device]));
    const ports = {};
    for (const deviceId of portDeviceIds) {
      const device = byId.get(deviceId);
      if (!device) continue;
      const portIds = (device.ports ?? []).map((port) => port.id);
      const chosen = large ? pickEven(portIds, 4) : portIds;
      for (const portId of chosen) {
        const point = api.portGlyphCenter(deviceId, portId);
        if (point) ports[`${deviceId}|${portId}`] = point;
      }
    }
    const linkIds = large ? pickEven(links, 64) : links;
    const linkGeometry = {};
    for (const linkId of linkIds) {
      linkGeometry[linkId] = {
        p0: api.cablePointAt(linkId, 0),
        p50: api.cablePointAt(linkId, 0.5),
        p100: api.cablePointAt(linkId, 1),
        label: api.cableLabelCenter(linkId),
        projection: api.labelProjection(linkId),
      };
    }
    const rects = {};
    for (const device of devices) rects[device.id] = api.deviceCardRect(device.id);
    const coverage = {};
    for (const device of devices) {
      const geometry = api.coverageGeometry(device.id);
      if (!geometry) continue;
      coverage[device.id] = {
        ...geometry,
        handles: {
          radius: api.coverageHandleAt(device.id, 'radius'),
          rotate: api.coverageHandleAt(device.id, 'rotate'),
          angle: api.coverageHandleAt(device.id, 'angle', 1),
          angleLower: api.coverageHandleAt(device.id, 'angle', -1),
        },
      };
    }
    return {
      counts: {
        devices: devices.length,
        links: links.length,
        portDevices: portDeviceIds.length,
        ports: Object.keys(ports).length,
        linksSampled: linkIds.length,
        coverage: Object.keys(coverage).length,
      },
      content: api.contentBounds(),
      rects,
      ports,
      links: linkGeometry,
      coverage,
    };
  });
}

/** 场景内不变式：矩形 / 端口 / 链路 / 覆盖 / 内容边界都必须是有限数值且在合理范围。 */
function validateGeometry(snapshot, sceneKey) {
  const issues = [];
  const eps = 0.01;
  const content = snapshot.content;
  const finitePoint = (point) =>
    Boolean(point) && Number.isFinite(point.x) && Number.isFinite(point.y);
  const inBounds = (point, box, pad = eps) =>
    finitePoint(point) &&
    point.x >= box.x - pad && point.x <= box.x + box.w + pad &&
    point.y >= box.y - pad && point.y <= box.y + box.h + pad;
  if (!content || !(content.w > 0) || !(content.h > 0) || !Number.isFinite(content.x) || !Number.isFinite(content.y)) {
    issues.push('contentBounds 为空或非法');
  }
  for (const [id, rect] of Object.entries(snapshot.rects)) {
    if (!rect || !(rect.w > 0) || !(rect.h > 0) || !Number.isFinite(rect.x) || !Number.isFinite(rect.y)) {
      issues.push(`deviceCardRect(${id}) 非法`);
      continue;
    }
    if (content && (rect.x < content.x - eps || rect.y < content.y - eps ||
      rect.x + rect.w > content.x + content.w + eps || rect.y + rect.h > content.y + content.h + eps)) {
      issues.push(`deviceCardRect(${id}) 超出 contentBounds`);
    }
  }
  for (const [key, point] of Object.entries(snapshot.ports)) {
    const deviceId = key.slice(0, key.indexOf('|'));
    const rect = snapshot.rects[deviceId];
    if (!finitePoint(point)) issues.push(`portGlyphCenter(${key}) 非法`);
    else if (rect && (point.x < rect.x - eps || point.x > rect.x + rect.w + eps || point.y < rect.y - eps || point.y > rect.y + rect.h + eps)) {
      issues.push(`portGlyphCenter(${key}) 不在设备卡片内`);
    }
  }
  for (const [id, link] of Object.entries(snapshot.links)) {
    for (const field of ['p0', 'p50', 'p100', 'label']) {
      const point = link[field];
      if (!finitePoint(point)) issues.push(`链路 ${id} 的 ${field} 非法`);
      else if (content && !inBounds(point, content)) issues.push(`链路 ${id} 的 ${field} 超出 contentBounds`);
    }
    const projection = link.projection;
    if (!projection || !Number.isFinite(projection.ratio) || projection.ratio < -eps || projection.ratio > 1 + eps) {
      issues.push(`labelProjection(${id}).ratio 非法`);
    }
    if (!projection || !(projection.distance <= 0.5)) {
      issues.push(`labelProjection(${id}).distance=${projection?.distance}（标签不在折线上）`);
    }
  }
  for (const [id, geometry] of Object.entries(snapshot.coverage)) {
    if (!finitePoint(geometry.center) || !(geometry.radiusWorld > 0) || !(geometry.radiusM > 0)) {
      issues.push(`coverageGeometry(${id}) 非法`);
    }
    for (const [handle, point] of Object.entries(geometry.handles ?? {})) {
      if (!finitePoint(point)) issues.push(`coverageHandleAt(${id}, ${handle}) 非法`);
    }
  }
  if (issues.length > 0) {
    fail(`${sceneKey} 几何不变式`, `${issues.length} 项：${issues.slice(0, 3).join('；')}`);
  }
  return issues.length === 0;
}

function firstDiff(a, b, path = '$', eps = 1e-6) {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) > eps ? `${path}: ${a} ≠ ${b}` : null;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return `${path}: 数组长度不同`;
    for (let index = 0; index < a.length; index += 1) {
      const diff = firstDiff(a[index], b[index], `${path}[${index}]`, eps);
      if (diff) return diff;
    }
    return null;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      const diff = firstDiff(a[key], b[key], `${path}.${key}`, eps);
      if (diff) return diff;
    }
    return null;
  }
  return a === b ? null : `${path}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;
}

/* ────────────────────────────── 外观 / 主题 ────────────────────────────── */

function applyVariant(page, skin, mode) {
  return page.evaluate(async ({ nextSkin, nextMode }) => {
    const api = window.__toposmith;
    const root = document.documentElement;
    const beforeWorld = api.getState().world;
    api.setAppearance({ skin: nextSkin, mode: nextMode });
    await new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame)));
    const appearance = api.appearance();
    const style = getComputedStyle(root);
    return {
      sameWorld: api.getState().world === beforeWorld,
      appearance,
      dataset: { skin: root.dataset.skin ?? null, mode: root.dataset.mode ?? null },
      surfaceCanvas: style.getPropertyValue('--skin-surface-canvas').trim(),
      themeToken: style.getPropertyValue('--skin-theme-color').trim(),
      metaTheme: document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? null,
    };
  }, { nextSkin: skin, nextMode: mode });
}

function checkVariantTheme(skin, mode, probe, expected) {
  const tag = `${skin}/${mode}`;
  if (!expected) {
    fail(`主题 ${tag}`, 'skins.css 中找不到该变体');
    return;
  }
  check(`主题 ${tag}：DOM data-skin/data-mode`,
    probe.dataset.skin === skin && probe.dataset.mode === mode,
    `dataset=${probe.dataset.skin}/${probe.dataset.mode}`);
  check(`主题 ${tag}：appearance() 一致`,
    probe.appearance?.skin === skin && probe.appearance?.mode === mode && probe.appearance?.appliedMode === mode,
    JSON.stringify(probe.appearance));
  check(`主题 ${tag}：--skin-surface-canvas 生效`,
    eqToken(probe.surfaceCanvas, expected.surfaceCanvas),
    `期望 ${expected.surfaceCanvas}，实际 ${probe.surfaceCanvas}`);
  check(`主题 ${tag}：--skin-theme-color 生效`,
    eqToken(probe.themeToken, expected.themeColor),
    `期望 ${expected.themeColor}，实际 ${probe.themeToken}`);
  check(`主题 ${tag}：meta theme-color 一致`,
    eqToken(probe.appearance?.themeColor, expected.themeColor) && eqToken(probe.metaTheme, expected.themeColor),
    `meta=${probe.metaTheme} appearance=${probe.appearance?.themeColor}`);
  check(`主题 ${tag}：切换外观不动 world 引用`, probe.sameWorld === true);
}

/* ────────────────────────────── 命中测试 ────────────────────────────── */

async function hitTest(page) {
  const target = await page.evaluate(() => {
    const api = window.__toposmith;
    const state = api.getState();
    const canvas = document.querySelector('canvas');
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const viewport = state.viewport;
    const toScreen = (point) => ({
      x: rect.left + point.x * viewport.k + viewport.x,
      y: rect.top + point.y * viewport.k + viewport.y,
    });
    const usable = (point) =>
      point.x > rect.left + 16 && point.x < rect.right - 310 &&
      point.y > rect.top + 16 && point.y < rect.bottom - 16;
    for (const device of state.scenario.devices) {
      if (device.mount || device.kind === 'rack') continue;
      const port = (device.ports ?? []).find((item) => (item.side ?? 'front') === 'front');
      if (!port) continue;
      const grab = api.deviceGrabPoint(device.id);
      const glyph = api.portGlyphCenter(device.id, port.id);
      if (!grab || !glyph) continue;
      const grabScreen = toScreen(grab);
      const portScreen = toScreen(glyph);
      if (!usable(grabScreen) || !usable(portScreen)) continue;
      return { deviceId: device.id, portId: port.id, grabScreen, portScreen };
    }
    return null;
  });
  if (!target) {
    fail('命中测试', 'office 场景里找不到可点的未上架设备（需带正面端口且避开右上角图例）');
    return false;
  }
  await page.mouse.click(target.grabScreen.x, target.grabScreen.y);
  await page.waitForTimeout(140);
  const afterDevice = await page.evaluate(() => {
    const selection = window.__toposmith.getState().selection;
    return { devices: selection.devices, cables: selection.cables, port: selection.port ?? null };
  });
  const deviceHit = afterDevice.devices.includes(target.deviceId);
  await page.mouse.click(target.portScreen.x, target.portScreen.y);
  await page.waitForTimeout(140);
  const afterPort = await page.evaluate(() => {
    const selection = window.__toposmith.getState().selection;
    return { devices: selection.devices, cables: selection.cables, port: selection.port ?? null };
  });
  const portHit =
    afterPort.port?.deviceId === target.deviceId && afterPort.port?.portId === target.portId;
  await page.evaluate(() => {
    window.__toposmith.getState().clearSelection();
    window.__toposmith.getState().dismissToast();
  });
  await page.mouse.move(120, 995);
  await page.waitForTimeout(80);
  check('命中：点击设备卡片选中设备', deviceHit, JSON.stringify(afterDevice));
  check(`命中：点击端口 ${target.portId} 选中端口`, portHit, JSON.stringify(afterPort));
  if (verbose) {
    console.log(`  命中目标：${target.deviceId} · grab(${target.grabScreen.x.toFixed(1)}, ${target.grabScreen.y.toFixed(1)}) · port(${target.portScreen.x.toFixed(1)}, ${target.portScreen.y.toFixed(1)})`);
  }
  return deviceHit && portHit;
}

/* ────────────────────────────── UI 烟测 ────────────────────────────── */

async function uiSanity(page) {
  const info = await page.evaluate(() => {
    const side = (name) => {
      const root = document.querySelector(`[data-sidebar="${name}"]`);
      const tabs = [...(root?.querySelectorAll('[role="tab"]') ?? [])].map((element) => ({
        id: element.dataset.cardId ?? null,
        text: element.textContent.trim(),
        selected: element.getAttribute('aria-selected') === 'true',
      }));
      const panel = root?.querySelector('[role="tabpanel"]');
      return {
        tabs,
        active: tabs.find((tab) => tab.selected)?.id ?? null,
        panelLabel: panel?.getAttribute('aria-label') ?? null,
        panelText: panel?.innerText ?? '',
      };
    };
    return { left: side('left'), right: side('right') };
  });
  check('右侧栏 5 个页签', info.right.tabs.length === 5, info.right.tabs.map((tab) => `${tab.id}:${tab.text}`).join(' / '));
  check('右侧栏含「矩阵」页签', info.right.tabs.some((tab) => tab.id === 'matrix' && tab.text === '矩阵'),
    info.right.tabs.map((tab) => tab.text).join(' / '));
  check('左侧栏 3 页签（设备目录 / 节点树 / 最近）', info.left.tabs.length === 3, info.left.tabs.map((tab) => tab.text).join(' / '));

  await page.locator('[data-sidebar="right"] [role="tab"][data-card-id="matrix"]').click();
  await page.waitForFunction(() =>
    document.querySelector('[data-sidebar="right"] [role="tabpanel"]')?.getAttribute('aria-label') === '矩阵',
  null, { timeout: 5000 });
  // 矩阵 / 诊断 / 对比 / 判分页签已按需加载：等矩阵正文出现，避免读到 Suspense fallback
  await page.waitForFunction(
    () => document.querySelector('[data-sidebar="right"] [role="tabpanel"]')?.textContent?.includes('运行矩阵'),
    null,
    { timeout: 5000 },
  );
  const matrix = await page.evaluate(() => {
    const root = document.querySelector('[data-sidebar="right"]');
    const selected = root?.querySelector('[role="tab"][aria-selected="true"]');
    const panel = root?.querySelector('[role="tabpanel"]');
    return {
      selectedId: selected?.getAttribute('data-card-id') ?? null,
      panelLabel: panel?.getAttribute('aria-label') ?? null,
      text: panel?.innerText ?? '',
    };
  });
  check('点击「矩阵」页签：切页成功', matrix.selectedId === 'matrix' && matrix.panelLabel === '矩阵',
    `selected=${matrix.selectedId} panel=${matrix.panelLabel}`);
  check('矩阵面板渲染（批量可达性 / 运行矩阵）',
    matrix.text.includes('批量可达性') && matrix.text.includes('运行矩阵'),
    matrix.text.slice(0, 80).replace(/\n/g, ' | '));

  await page.locator('[data-sidebar="right"] [role="tab"][data-card-id="inspector"]').click();
  await page.waitForFunction(() =>
    document.querySelector('[data-sidebar="right"] [role="tabpanel"]')?.getAttribute('aria-label') === '检查器',
  null, { timeout: 5000 });
  const inspector = await page.evaluate(() => {
    const panel = document.querySelector('[data-sidebar="right"] [role="tabpanel"]');
    return panel?.getAttribute('aria-label') ?? null;
  });
  check('切回「检查器」页签', inspector === '检查器', String(inspector));

  await page.keyboard.press('Control+Shift+P');
  await page.waitForSelector('[role="dialog"][aria-label="命令菜单"]', { timeout: 8000 });
  // 面板打开后 setTimeout(0) 才把焦点放进搜索框；等焦点就位再读内容 / 按 Esc
  await page.waitForFunction(
    () => document.activeElement?.getAttribute('aria-label') === '命令搜索',
    null,
    { timeout: 3000 },
  ).catch(() => {});
  await page.waitForTimeout(120);
  const palette = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="命令菜单"]');
    const rows = [...(dialog?.querySelectorAll('[data-command-id]') ?? [])];
    const footer = dialog?.querySelector('footer')?.innerText ?? '';
    return { count: rows.length, footer, firstId: rows[0]?.dataset.commandId ?? null };
  });
  check('命令面板可打开并列出 37 条命令', palette.count === 37, `count=${palette.count}`);
  check('命令面板页脚计数与 DOM 行数一致', palette.footer.includes(`${palette.count} 条命令`),
    palette.footer.replace(/\n/g, ' ').slice(-40));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[role="dialog"][aria-label="命令菜单"]'), null, { timeout: 5000 });
  check('Esc 可关闭命令面板', true);
  return { commandCount: palette.count, leftTabs: info.left.tabs.length, rightTabs: info.right.tabs.length };
}

/* ────────────────────────────── 截图校验 ────────────────────────────── */

function validateScreenshots(paths) {
  let bytes = 0;
  for (const file of paths) {
    const label = relative(ROOT, file);
    if (!existsSync(file)) {
      fail('截图缺失', label);
      continue;
    }
    const size = statSync(file).size;
    bytes += size;
    if (size < 10 * 1024) {
      fail('截图过小（疑似空白）', `${label}（${size} B）`);
      continue;
    }
    const header = readFileSync(file).subarray(0, 24);
    const isPng = header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const width = header.readUInt32BE(16);
    const height = header.readUInt32BE(20);
    if (!isPng || width !== VIEWPORT.width || height !== VIEWPORT.height) {
      fail('截图格式 / 尺寸不对', `${label}：png=${isPng} ${width}×${height}`);
    }
  }
  return bytes;
}

/* ────────────────────────────── 主流程 ────────────────────────────── */

const hint = cjkFontHint();
if (hint) console.warn(hint);

const startedAt = Date.now();
const expected = readThemeExpectations();
for (const variant of VARIANTS) {
  if (!expected.has(`${variant.skin}/${variant.mode}`)) {
    fail('skins.css 变体缺失', `${variant.skin}/${variant.mode}`);
  }
}
mkdirSync(outDir, { recursive: true });

let browser = null;
const pageErrors = [];
const shots = [];
let ui = null;
const stats = { office: null, idc: null, hits: false };

try {
  const chromium = loadChromium();
  browser = await chromium.launch({ env: { ...process.env } });
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error?.message ?? String(error)}`));

  page.setDefaultTimeout(20000);
  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  } catch (error) {
    throw new Error(`无法打开 ${baseUrl}（开发服务未启动？）：${error?.message ?? error}`);
  }
  // 清掉历史布局 / 场景 / 皮肤，保证从默认布局（右栏 5 页签）开始
  await page.evaluate(() => { try { localStorage.clear(); } catch { /* 忽略 */ } });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => Boolean(window.__toposmith) && window.__toposmith.getState().canvasSize.width > 100,
    null,
    { timeout: 30000 },
  );
  await page.evaluate(() => document.fonts?.ready);
  await waitFrames(page, 2);
  await page.mouse.move(120, 995);

  for (const scene of SCENES) {
    console.log(`skin-qa: 场景 ${scene.key}（${scene.label}）…`);
    await page.evaluate((key) => {
      const api = window.__toposmith;
      api.setAppearance({ skin: 'a1-survey', mode: 'light' });
      api.getState().dismissToast();
      api.getState().loadPreset(key);
      api.getState().dismissToast();
    }, scene.key);
    await page.waitForFunction(({ key, minDevices }) => {
      const state = window.__toposmith.getState();
      return state.scenario.devices.length >= minDevices && state.world.links.length > 0 && state.scenario.id?.includes(key === 'idc' ? 'idc' : 'office');
    }, { key: scene.key, minDevices: scene.minDevices }, { timeout: 30000 }).catch(() => {});
    await waitFrames(page, 2);
    await page.waitForTimeout(scene.key === 'idc' ? 700 : 250);
    await page.evaluate(() => window.__toposmith.getState().dismissToast());
    await page.mouse.move(120, 995);

    const base = await readGeometry(page);
    if (verbose) {
      console.log(`  基准：${base.counts.devices} 设备 / ${base.counts.links} 链路 · 端口采样 ${base.counts.ports}（${base.counts.portDevices} 台设备）· 链路采样 ${base.counts.linksSampled} · 覆盖 ${base.counts.coverage}`);
    }
    check(`${scene.key} 设备数 ≥ ${scene.minDevices}`, base.counts.devices >= scene.minDevices, `实际 ${base.counts.devices}`);
    check(`${scene.key} 链路数 ≥ ${scene.minLinks}`, base.counts.links >= scene.minLinks, `实际 ${base.counts.links}`);
    check(`${scene.key} 存在覆盖几何`, base.counts.coverage >= 1, `实际 ${base.counts.coverage}`);
    validateGeometry(base, scene.key);

    if (scene.key === 'office') {
      stats.hits = await hitTest(page);
    }

    let matched = 0;
    for (const variant of VARIANTS) {
      const tag = `${variant.skin}/${variant.mode}`;
      const probe = await applyVariant(page, variant.skin, variant.mode);
      checkVariantTheme(variant.skin, variant.mode, probe, expected.get(tag));
      const snapshot = await readGeometry(page);
      const diff = firstDiff(base, snapshot);
      if (diff) fail(`几何跨皮肤一致 ${scene.key} ${tag}`, diff);
      else matched += 1;
      await page.waitForTimeout(140);
      const file = join(outDir, `${variant.skin}-${variant.mode}-${scene.key}.png`);
      await page.screenshot({ path: file });
      shots.push(file);
    }
    stats[scene.key] = { counts: base.counts, matched, total: VARIANTS.length };
    console.log(`  ${scene.key}：几何一致 ${matched}/${VARIANTS.length}，截图 ${VARIANTS.length} 张`);
  }

  ui = await uiSanity(page);
  await waitFrames(page, 2);
} catch (error) {
  fail('运行异常', error?.stack ?? String(error));
} finally {
  if (browser) await browser.close().catch(() => {});
}

/* 控制台错误 */
check('console error / pageerror 数为 0', pageErrors.length === 0,
  pageErrors.length > 0 ? `${pageErrors.length} 条：${pageErrors.slice(0, 5).join(' | ')}` : '0 条');

/* 截图校验 */
const expectedFiles = SCENES.flatMap((scene) =>
  VARIANTS.map((variant) => join(outDir, `${variant.skin}-${variant.mode}-${scene.key}.png`)),
);
for (const file of expectedFiles) {
  if (!shots.includes(file)) shots.push(file);
}
const shotBytes = validateScreenshots(shots);
check(`截图数量 = ${EXPECTED_SHOTS}`, expectedFiles.every((file) => existsSync(file)), `已写 ${shots.length} 张`);

/* ────────────────────────────── 总结 ────────────────────────────── */

const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
const passed = failures.length === 0;
if (passed) {
  console.log('');
  console.log(`skin-qa: 通过（${elapsed}s）`);
  console.log(`  变体：${VARIANTS.length}（${SKIN_IDS.length} 皮肤 × 浅/深） · 场景：${SCENES.map((scene) => scene.key).join(' + ')}`);
  console.log(`  截图：${shots.length}/${EXPECTED_SHOTS} 张 1600×1000 PNG（${(shotBytes / 1024 / 1024).toFixed(1)} MiB）→ ${outLabel}`);
  for (const scene of SCENES) {
    const info = stats[scene.key];
    if (!info) continue;
    console.log(`  几何 ${scene.key}：${info.matched}/${info.total} 与基准一致（${info.counts.devices} 设备 / ${info.counts.links} 链路；端口采样 ${info.counts.ports}，链路采样 ${info.counts.linksSampled}，覆盖 ${info.counts.coverage}）`);
  }
  console.log(`  命中：office 设备点击 ${stats.hits ? 'PASS' : 'FAIL'}（真实鼠标事件）`);
  if (ui) {
    const commandNote = `${ui.commandCount}（左栏 ${ui.leftTabs} 页 / 右栏 ${ui.rightTabs} 页）`;
    console.log(`  UI：右栏 ${ui.rightTabs} 页签（含矩阵）· 左栏 ${ui.leftTabs} 页签 · 页签切换正常 · 命令面板 ${commandNote}`);
  }
  console.log('  console/page errors：0');
} else {
  console.error('');
  console.error(`skin-qa: 失败（${failures.length} 项，用时 ${elapsed}s）`);
  for (const failure of failures) {
    console.error(`  ✗ ${failure.name}${failure.detail ? ` — ${failure.detail}` : ''}`);
  }
  console.error(`  截图：${shots.length}/${EXPECTED_SHOTS} → ${outLabel}`);
}
process.exitCode = passed ? 0 : 1;
