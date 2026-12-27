/**
 * 3D 空间画布调色与信号着色单测（不依赖 three / DOM）。
 *
 * 重点验证：CSS 颜色归一化（避免 THREE.Color 因 alpha 打 warning）、
 * RSSI → 质量档位边界、质量 → 语义色 / 不透明度映射，以及无 DOM 时
 * readSitePalette 的兜底行为。
 */

import { describe, expect, it } from 'vitest';
import type { SignalQuality } from '@toposmith/anvil';
import { DEFAULT_PALETTE } from '../../../render/palette';
import {
  opaqueCssColor,
  qualityForRssi,
  readSitePalette,
  signalColor,
  signalOpacity,
  type SitePalette,
} from '../site-palette';

const QUALITIES: SignalQuality[] = ['excellent', 'good', 'fair', 'weak'];

describe('opaqueCssColor：THREE 安全的颜色字符串', () => {
  it('3/6 位 hex 原样保留', () => {
    expect(opaqueCssColor('#abc', '#000000')).toBe('#abc');
    expect(opaqueCssColor('#A1B2C3', '#000000')).toBe('#A1B2C3');
  });

  it('带 alpha 的 4/8 位 hex 去掉 alpha 通道', () => {
    expect(opaqueCssColor('#abcd', '#000000')).toBe('#abc');
    expect(opaqueCssColor('#A1B2C3D4', '#000000')).toBe('#A1B2C3');
  });

  it('rgba / rgb 归一化为逗号分隔的 rgb()，丢弃 alpha', () => {
    expect(opaqueCssColor('rgba(21, 37, 54, 0.12)', '#000000')).toBe('rgb(21, 37, 54)');
    expect(opaqueCssColor('rgb(21,37,54)', '#000000')).toBe('rgb(21, 37, 54)');
    expect(opaqueCssColor('rgb(21 37 54 / 50%)', '#000000')).toBe('rgb(21, 37, 54)');
    expect(opaqueCssColor('rgba(21 37 54 / 0.12)', '#000000')).toBe('rgb(21, 37, 54)');
  });

  it('rgb 百分比与越界值被换算 / 钳制到 0–255', () => {
    expect(opaqueCssColor('rgb(100%, 0%, 50%)', '#000000')).toBe('rgb(255, 0, 128)');
    expect(opaqueCssColor('rgb(300, -10, 12.6)', '#000000')).toBe('rgb(255, 0, 13)');
  });

  it('hsl / hsla 归一化为不带 alpha 的 hsl()', () => {
    expect(opaqueCssColor('hsl(210, 40%, 50%)', '#000000')).toBe('hsl(210, 40%, 50%)');
    expect(opaqueCssColor('hsla(210, 40%, 50%, 0.5)', '#000000')).toBe('hsl(210, 40%, 50%)');
    expect(opaqueCssColor('hsl(210 40% 50% / 0.5)', '#000000')).toBe('hsl(210, 40%, 50%)');
  });

  it('命名色交给 THREE.Color 处理', () => {
    expect(opaqueCssColor('white', '#000000')).toBe('white');
    expect(opaqueCssColor('transparent', '#000000')).toBe('transparent');
  });

  it('空值 / var() 链 / 无法解析的语法回落 fallback', () => {
    expect(opaqueCssColor('', '#123456')).toBe('#123456');
    expect(opaqueCssColor('   ', '#123456')).toBe('#123456');
    expect(opaqueCssColor('var(--skin-canvas-bg)', '#123456')).toBe('#123456');
    expect(opaqueCssColor('color(srgb 1 0 0)', '#123456')).toBe('#123456');
    expect(opaqueCssColor('#12345', '#123456')).toBe('#123456');
    expect(opaqueCssColor('rgb(a, b, c)', '#123456')).toBe('#123456');
    expect(opaqueCssColor('hsl(a, 10%, 10%)', '#123456')).toBe('#123456');
    expect(opaqueCssColor('rgb(10, 20)', '#123456')).toBe('#123456');
  });

  it('非字符串输入安全回落（防御运行期脏数据）', () => {
    expect(opaqueCssColor(undefined as unknown as string, '#123456')).toBe('#123456');
    expect(opaqueCssColor(null as unknown as string, '#123456')).toBe('#123456');
  });

  it('输出永不含 alpha（rgba / 8 位 hex），避免 THREE.Color 打 warning', () => {
    const inputs = [
      '#aabbccdd',
      '#abcd',
      'rgba(1, 2, 3, 0.4)',
      'rgb(1 2 3 / 0.4)',
      'hsla(10, 20%, 30%, 0.4)',
    ];
    for (const input of inputs) {
      const out = opaqueCssColor(input, '#000000');
      expect(out.startsWith('rgba(')).toBe(false);
      expect(out.startsWith('hsla(')).toBe(false);
      expect(/^#[0-9a-f]{8}$/i.test(out)).toBe(false);
    }
  });
});

describe('qualityForRssi：RSSI → 质量档位', () => {
  it('阈值边界正确（-55 优 / -67 良 / -78 中）', () => {
    expect(qualityForRssi(-30)).toBe('excellent');
    expect(qualityForRssi(-55)).toBe('excellent');
    expect(qualityForRssi(-55.01)).toBe('good');
    expect(qualityForRssi(-67)).toBe('good');
    expect(qualityForRssi(-67.01)).toBe('fair');
    expect(qualityForRssi(-78)).toBe('fair');
    expect(qualityForRssi(-78.01)).toBe('weak');
    expect(qualityForRssi(-95)).toBe('weak');
  });

  it('非有限值回落 weak（不抛错）', () => {
    expect(qualityForRssi(Number.NaN)).toBe('weak');
    expect(qualityForRssi(Number.POSITIVE_INFINITY)).toBe('weak');
    expect(qualityForRssi(Number.NEGATIVE_INFINITY)).toBe('weak');
  });
});

describe('signalColor / signalOpacity：质量 → 视觉编码', () => {
  const palette: Pick<SitePalette, 'path' | 'measure' | 'warning' | 'danger'> = {
    path: '#11aa55',
    measure: '#22bbcc',
    warning: '#cc8800',
    danger: '#dd2222',
  };

  it('四档质量映射到四个不同的皮肤语义色', () => {
    expect(signalColor('excellent', palette)).toBe('#11aa55');
    expect(signalColor('good', palette)).toBe('#22bbcc');
    expect(signalColor('fair', palette)).toBe('#cc8800');
    expect(signalColor('weak', palette)).toBe('#dd2222');
    const colors = QUALITIES.map((q) => signalColor(q, palette));
    expect(new Set(colors).size).toBe(4);
  });

  it('未知质量兜底为 danger（不返回 undefined）', () => {
    expect(signalColor('bogus' as SignalQuality, palette)).toBe('#dd2222');
  });

  it('不透明度随质量单调下降且都在 (0, 1] 内', () => {
    const values = QUALITIES.map((q) => signalOpacity(q));
    for (const v of values) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(values[0]).toBeGreaterThan(values[1]!);
    expect(values[1]).toBeGreaterThan(values[2]!);
    expect(values[2]).toBeGreaterThan(values[3]!);
    expect(signalOpacity('bogus' as SignalQuality)).toBe(values[3]);
  });
});

describe('readSitePalette：无 DOM 时的兜底调色板', () => {
  it('Node 环境（无 document）返回默认暗色画布调色板，不抛错', () => {
    expect(typeof document).toBe('undefined');
    const palette = readSitePalette();
    expect(palette.mode).toBe('dark');
    expect(palette.background).toBe(DEFAULT_PALETTE.canvasBg);
    expect(palette.ink).toBe(DEFAULT_PALETTE.text);
    expect(palette.selection).toBe(DEFAULT_PALETTE.selection);
    expect(palette.warning).toBe(DEFAULT_PALETTE.warning);
    expect(palette.danger).toBe(DEFAULT_PALETTE.danger);
    expect(palette.path).toBe(DEFAULT_PALETTE.path);
    expect(palette.measure).toBe(DEFAULT_PALETTE.measure);
    expect(palette.gridOpacity).toBeGreaterThan(0);
    expect(palette.gridOpacity).toBeLessThanOrEqual(1);
  });

  it('设备色覆盖 11 种 DeviceKind，且全部是 THREE 安全色', () => {
    const palette = readSitePalette();
    expect(Object.keys(palette.device).sort()).toEqual(
      ['ap', 'base-station', 'cloud', 'computer', 'embedded', 'mobile', 'olt', 'ont', 'rack', 'router', 'switch'],
    );
    for (const value of Object.values(palette.device)) {
      expect(value).toMatch(/^(#[0-9a-f]{3,6}|rgb\([^)]+\)|hsl\([^)]+\)|[a-z]+)$/i);
      expect(value.startsWith('rgba(')).toBe(false);
    }
    expect(palette.device.ap.toLowerCase()).toBe('#4f46e5');
    expect(palette.device['base-station'].toLowerCase()).toBe('#a855f7');
  });

  it('网格色与辅助色均从 rgba 归一化成 THREE 安全色', () => {
    const palette = readSitePalette();
    for (const value of [palette.grid, palette.gridCenter, palette.ink, palette.inkMuted, palette.accent, palette.selection]) {
      expect(value.startsWith('rgba(')).toBe(false);
      expect(/^#[0-9a-f]{8}$/i.test(value)).toBe(false);
    }
    expect(palette.grid).toBe('rgb(148, 163, 184)');
    expect(palette.gridCenter).toBe(DEFAULT_PALETTE.accent);
  });

  it('与 signalColor 组合可用：四档质量均得到非空颜色', () => {
    const palette = readSitePalette();
    for (const quality of QUALITIES) {
      expect(signalColor(quality, palette)).toMatch(/^#|^rgb\(/);
    }
  });
});
