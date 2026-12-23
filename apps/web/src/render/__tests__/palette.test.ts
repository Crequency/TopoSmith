/**
 * 画布调色板单测
 *
 * 画布是「CSS 变量 → JS」的边界：Node 单测没有 document、CSS 也可能还没加载，
 * 此时必须稳定回落到默认暗色调色板（当前观感），否则测试与首帧都会拿到空颜色。
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_FONT_MONO,
  DEFAULT_FONT_SANS,
  DEFAULT_PALETTE,
  currentCanvasPalette,
  withAlpha,
} from '../palette';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('默认调色板（无 DOM 兜底）', () => {
  it('Node 环境没有 document：currentCanvasPalette() 返回默认暗色调色板', () => {
    expect(typeof document).toBe('undefined');
    const palette = currentCanvasPalette();
    expect(palette).toBe(DEFAULT_PALETTE);
    expect(palette.mode).toBe('dark');
    expect(palette.fontSans).toBe(DEFAULT_FONT_SANS);
    expect(palette.fontMono).toBe(DEFAULT_FONT_MONO);
    // 默认观感 = 迁移前 draw.ts 的颜色
    expect(palette.cardBg).toBe('#0f172a');
    expect(palette.cardBorder).toBe('#1e293b');
    expect(palette.text).toBe('#e2e8f0');
    expect(palette.grid).toBe('rgba(148, 163, 184, 0.10)');
    expect(palette.selection).toBe('#facc15');
    expect(palette.path).toBe('#4ade80');
    expect(palette.flowOk).toBe('#22d3ee');
    expect(palette.flowFail).toBe('#f87171');
    expect(palette.signalGlow).toBe('#ffffff');
    expect(palette.switchWarn).toBe('#fbbf24');
    // 11 种设备类型色都在
    expect(Object.keys(palette.device).sort()).toEqual(
      [
        'ap',
        'base-station',
        'cloud',
        'computer',
        'embedded',
        'mobile',
        'olt',
        'ont',
        'rack',
        'router',
        'switch',
      ].sort(),
    );
    expect(palette.device.switch).toBe('#9333ea');
    expect(palette.device['base-station']).toBe('#a855f7');
  });

  it('withAlpha 支持 hex / rgb() / hsl()，默认信号高光与迁移前一致', () => {
    expect(withAlpha('#7dd3fc', 0.5)).toBe('rgba(125, 211, 252, 0.5)');
    expect(withAlpha('#fff', 0.05)).toBe('rgba(255, 255, 255, 0.05)');
    expect(withAlpha('#ffffff', 0.05)).toBe('rgba(255, 255, 255, 0.05)');
    expect(withAlpha('rgb(56, 189, 248)', 0.42)).toBe('rgba(56, 189, 248, 0.42)');
    expect(withAlpha('rgba(56, 189, 248, 0.85)', 0.1)).toBe('rgba(56, 189, 248, 0.1)');
    expect(withAlpha('hsl(145 85% 25%)', 0.5)).toBe('hsla(145, 85%, 25%, 0.5)');
    // 解析不了的串原样返回，不丢颜色
    expect(withAlpha('color-mix(in oklab, red, blue)', 0.5)).toBe(
      'color-mix(in oklab, red, blue)',
    );
  });
});

describe('按 data-skin / data-mode 读取并缓存', () => {
  it('读 CSS 变量、按模式取色，并缓存到 skin|mode 变化为止', async () => {
    const variables: Record<string, string> = {
      '--skin-canvas-card-bg': '#f1eadb',
      '--skin-device-router': '#2f5d8a',
      '--skin-canvas-bg': '#f7f2e5',
      '--skin-font-sans': "'Noto Sans SC', sans-serif",
    };
    const dataset: Record<string, string> = { skin: 'a1-survey', mode: 'light' };
    vi.stubGlobal('document', { documentElement: { dataset } });
    vi.stubGlobal('getComputedStyle', () => ({
      getPropertyValue: (name: string) => variables[name] ?? '',
    }));

    vi.resetModules();
    const mod = await import('../palette');
    const first = mod.currentCanvasPalette();

    expect(first.mode).toBe('light');
    expect(first.cardBg).toBe('#f1eadb');
    expect(first.device.router).toBe('#2f5d8a');
    expect(first.canvasBg).toBe('#f7f2e5');
    expect(first.fontSans).toBe("'Noto Sans SC', sans-serif");
    // 未定义的 token 回落到默认暗色值
    expect(first.text).toBe(DEFAULT_PALETTE.text);
    expect(first.device.ont).toBe(DEFAULT_PALETTE.device.ont);

    // 同一个 skin|mode：缓存命中（即使 CSS 变量在底层变了也不重读）
    variables['--skin-canvas-card-bg'] = '#000000';
    expect(mod.currentCanvasPalette()).toBe(first);
    expect(mod.currentCanvasPalette().cardBg).toBe('#f1eadb');

    // 切换模式（data-mode 是 applyAppearance 先写好的）：重新读取
    dataset.mode = 'dark';
    const dark = mod.currentCanvasPalette();
    expect(dark).not.toBe(first);
    expect(dark.mode).toBe('dark');
    expect(dark.cardBg).toBe('#000000');
  });
});
