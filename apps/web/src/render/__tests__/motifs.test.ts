/**
 * 画布母题（A1 hatch / A2 反白卡头 + 点阵 + 方块标签 / C1 点阵网格）单测。
 *
 * 母题是「皮肤 → 离散视觉语言」的数据表；draw.ts 只按字段分支，不识别皮肤 id。
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { SKIN_IDS } from '../../skins/registry';
import {
  DEFAULT_MOTIFS,
  DEFAULT_PALETTE,
  SKIN_MOTIFS,
} from '../palette';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

function stubDom(skin: string, mode: string, variables: Record<string, string> = {}) {
  vi.stubGlobal('document', { documentElement: { dataset: { skin, mode } } });
  vi.stubGlobal('getComputedStyle', () => ({
    getPropertyValue: (name: string) => variables[name] ?? '',
  }));
}

describe('母题数据表', () => {
  it('默认母题 = 其它皮肤保持原观感：平涂 / 线网格 / 默认卡头 / 胶囊标签', () => {
    expect(DEFAULT_MOTIFS.coverageTexture).toBe('flat');
    expect(DEFAULT_MOTIFS.gridStyle).toBe('lines');
    expect(DEFAULT_MOTIFS.cardTitleStyle).toBe('default');
    expect(DEFAULT_MOTIFS.speedLabelStyle).toBe('pill');
    expect(DEFAULT_MOTIFS.cardCode).toBe('none');
    expect(DEFAULT_PALETTE.motifs).toBe(DEFAULT_MOTIFS);
  });

  it('每个皮肤 id 都有母题；只有 A1 / A2 / C1 偏离默认', () => {
    for (const id of SKIN_IDS) expect(SKIN_MOTIFS[id]).toBeTruthy();
    expect(SKIN_MOTIFS['a1-survey'].coverageTexture).toBe('hatch');
    expect(SKIN_MOTIFS['c1-workbench'].gridStyle).toBe('dots');
    expect(SKIN_MOTIFS['a2-swiss'].coverageTexture).toBe('dots');
    expect(SKIN_MOTIFS['a2-swiss'].cardTitleStyle).toBe('inverse');
    expect(SKIN_MOTIFS['a2-swiss'].speedLabelStyle).toBe('block');
    // A2 反白标题条右侧短码 S-01…；其它皮肤一律不显示短码
    expect(SKIN_MOTIFS['a2-swiss'].cardCode).toBe('s-index');
    for (const id of SKIN_IDS) {
      expect(SKIN_MOTIFS[id].cardCode).toBe(id === 'a2-swiss' ? 's-index' : 'none');
    }
    // A2 反白标题条：黑底 + 纸白字，与明暗模式无关
    expect(SKIN_MOTIFS['a2-swiss'].cardTitleBg).toBe('#111110');
    expect(SKIN_MOTIFS['a2-swiss'].cardTitleInk).toBe('#f7f6f1');
    for (const id of ['b2-rackface', 'b4-blueprint', 'b1-oscilloscope'] as const) {
      expect(SKIN_MOTIFS[id]).toEqual(DEFAULT_MOTIFS);
    }
    // A1 的覆盖纹理 / C1 的网格之外不扩散到其它母题
    expect(SKIN_MOTIFS['a1-survey'].gridStyle).toBe('lines');
    expect(SKIN_MOTIFS['a1-survey'].cardTitleStyle).toBe('default');
    expect(SKIN_MOTIFS['c1-workbench'].coverageTexture).toBe('flat');
  });
});

describe('currentCanvasPalette 读取母题', () => {
  it('按 data-skin 取母题（A2 浅 / 深同色反白卡头）', async () => {
    stubDom('a2-swiss', 'light');
    const mod = await import('../palette');
    const light = mod.currentCanvasPalette();
    expect(light.motifs).toEqual(SKIN_MOTIFS['a2-swiss']);
    expect(light.motifs.cardTitleBg).toBe('#111110');
    expect(light.motifs.cardTitleInk).toBe('#f7f6f1');

    vi.unstubAllGlobals();
    stubDom('a2-swiss', 'dark');
    const dark = mod.currentCanvasPalette();
    expect(dark.motifs).toEqual(SKIN_MOTIFS['a2-swiss']);
  });

  it('A1 / C1 / 其它皮肤：母题来自皮肤表', async () => {
    stubDom('a1-survey', 'light');
    const mod = await import('../palette');
    expect(mod.currentCanvasPalette().motifs.coverageTexture).toBe('hatch');

    vi.unstubAllGlobals();
    stubDom('c1-workbench', 'dark');
    expect(mod.currentCanvasPalette().motifs.gridStyle).toBe('dots');

    vi.unstubAllGlobals();
    stubDom('b2-rackface', 'light');
    expect(mod.currentCanvasPalette().motifs).toEqual(DEFAULT_MOTIFS);
  });

  it('skins.css 若提供 --skin-canvas-* 母题 token 则优先；非法值回落皮肤表', async () => {
    stubDom('b1-oscilloscope', 'dark', {
      '--skin-canvas-coverage-texture': 'dots',
      '--skin-canvas-grid-style': 'dots',
      '--skin-canvas-card-title-style': 'inverse',
      '--skin-canvas-speed-label-style': 'block',
      '--skin-canvas-card-code': 's-index',
      '--skin-canvas-card-title-bg': '#000000',
      '--skin-canvas-card-title-ink': '#ffffff',
    });
    const mod = await import('../palette');
    const palette = mod.currentCanvasPalette();
    expect(palette.motifs).toEqual({
      coverageTexture: 'dots',
      gridStyle: 'dots',
      cardTitleStyle: 'inverse',
      speedLabelStyle: 'block',
      cardCode: 's-index',
      cardTitleBg: '#000000',
      cardTitleInk: '#ffffff',
    });

    vi.unstubAllGlobals();
    stubDom('b1-oscilloscope', 'dark', {
      '--skin-canvas-coverage-texture': 'zigzag',
      '--skin-canvas-grid-style': '',
      '--skin-canvas-card-code': 'qr',
    });
    // 模块缓存按 skin|mode，清掉缓存后重新读取
    vi.resetModules();
    const fresh = await import('../palette');
    expect(fresh.currentCanvasPalette().motifs).toEqual(DEFAULT_MOTIFS);
  });

  it('切换皮肤 / 模式会重新读取母题', async () => {
    stubDom('a1-survey', 'light');
    const mod = await import('../palette');
    const first = mod.currentCanvasPalette();
    expect(first.motifs.coverageTexture).toBe('hatch');

    (document.documentElement.dataset as Record<string, string>).skin = 'a2-swiss';
    const next = mod.currentCanvasPalette();
    expect(next).not.toBe(first);
    expect(next.motifs.coverageTexture).toBe('dots');
    expect(next.motifs.cardTitleStyle).toBe('inverse');
  });
});
