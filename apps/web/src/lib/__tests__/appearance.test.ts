/**
 * 外观（Skin）设置的规范化与解析。
 *
 * 这一层决定「存档里是什么皮肤、DOM 上最终是什么模式」；它必须是纯函数，
 * 这样旧存档升级、坏数据回落、跟随系统这几件事都不依赖浏览器。
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_SKIN,
  SKINS,
  SKIN_IDS,
  isAppearanceMode,
  isSkinId,
  skinMetaOf,
} from '../../skins/registry';
import {
  applyAppearance,
  normalizeAppearance,
  resolveAppearance,
  resolveAppearanceMode,
} from '../appearance';
import { DEFAULT_SETTINGS, normalizeSettings } from '../settings';

describe('Skin 注册表', () => {
  it('六套设计语言，id 唯一且默认存在', () => {
    expect(SKIN_IDS).toHaveLength(6);
    expect(new Set(SKIN_IDS).size).toBe(6);
    expect(SKINS).toHaveLength(6);
    expect(SKIN_IDS).toContain(DEFAULT_SKIN);
    expect(isSkinId(DEFAULT_SKIN)).toBe(true);
    expect(isSkinId('nope')).toBe(false);
    expect(isSkinId(null)).toBe(false);
  });

  it('默认外观：A1 测绘图 + 跟随系统', () => {
    expect(DEFAULT_APPEARANCE).toEqual({ skin: 'a1-survey', mode: 'auto' });
  });

  it('每套皮肤都有浅/深两套预览色与四个色点', () => {
    for (const id of SKIN_IDS) {
      const meta = skinMetaOf(id);
      expect(meta.id).toBe(id);
      expect(meta.swatches).toHaveLength(4);
      for (const mode of ['light', 'dark'] as const) {
        const p = meta.preview[mode];
        expect(p.bg).toMatch(/^#[0-9a-f]{6}$/i);
        expect(p.card).toMatch(/^#[0-9a-f]{6}$/i);
        expect(p.accent).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it('未知 id 回落到 A1，不返回 undefined', () => {
    expect(skinMetaOf('nope' as never).id).toBe('a1-survey');
  });
});

describe('normalizeAppearance', () => {
  it('空值与坏值回落默认', () => {
    expect(normalizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance(undefined)).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance('a1-survey')).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance({})).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance({ skin: 'nope', mode: 'neon' })).toEqual(DEFAULT_APPEARANCE);
  });

  it('合法值原样保留，模式下限是 auto/light/dark', () => {
    expect(normalizeAppearance({ skin: 'c1-workbench', mode: 'dark' })).toEqual({
      skin: 'c1-workbench',
      mode: 'dark',
    });
    expect(normalizeAppearance({ skin: 'b2-rackface', mode: 'auto' })).toEqual({
      skin: 'b2-rackface',
      mode: 'auto',
    });
    expect(isAppearanceMode('auto')).toBe(true);
    expect(isAppearanceMode('light')).toBe(true);
    expect(isAppearanceMode('dark')).toBe(true);
    expect(isAppearanceMode('system')).toBe(false);
  });

  it('只有 skin 或只有 mode 时，另一个补默认', () => {
    expect(normalizeAppearance({ skin: 'a2-swiss' })).toEqual({
      skin: 'a2-swiss',
      mode: DEFAULT_APPEARANCE.mode,
    });
    expect(normalizeAppearance({ mode: 'light' })).toEqual({
      skin: DEFAULT_APPEARANCE.skin,
      mode: 'light',
    });
  });
});

describe('resolveAppearanceMode', () => {
  it('显式 light/dark 不受系统影响', () => {
    const light = { skin: 'a1-survey', mode: 'light' } as const;
    const dark = { skin: 'a1-survey', mode: 'dark' } as const;
    expect(resolveAppearanceMode(light, true)).toBe('light');
    expect(resolveAppearanceMode(dark, false)).toBe('dark');
  });

  it('auto 跟随系统偏好', () => {
    const auto = { skin: 'a1-survey', mode: 'auto' } as const;
    expect(resolveAppearanceMode(auto, false)).toBe('light');
    expect(resolveAppearanceMode(auto, true)).toBe('dark');
  });

  it('resolveAppearance 返回皮肤 + 解析后的模式', () => {
    expect(resolveAppearance({ skin: 'b1-oscilloscope', mode: 'auto' }, true)).toEqual({
      skin: 'b1-oscilloscope',
      mode: 'dark',
    });
  });
});

describe('normalizeSettings 与外观', () => {
  it('旧存档（只有无线动画）升级后补默认外观，且保留动画设置', () => {
    expect(
      normalizeSettings({ wirelessAnimation: { mode: 'unified', style: 'beam' } }),
    ).toEqual({
      wirelessAnimation: { mode: 'unified', style: 'beam' },
      appearance: DEFAULT_APPEARANCE,
    });
  });

  it('只有外观的新存档不会把动画设置打回默认 —— 两边逐字段独立', () => {
    expect(
      normalizeSettings({ appearance: { skin: 'b2-rackface', mode: 'dark' } }),
    ).toEqual({
      wirelessAnimation: DEFAULT_SETTINGS.wirelessAnimation,
      appearance: { skin: 'b2-rackface', mode: 'dark' },
    });
  });

  it('外观坏值不连累动画设置', () => {
    expect(
      normalizeSettings({
        wirelessAnimation: { mode: 'unified', style: 'cell' },
        appearance: { skin: 'nope', mode: 'dark' },
      }),
    ).toEqual({
      wirelessAnimation: { mode: 'unified', style: 'cell' },
      appearance: { skin: DEFAULT_APPEARANCE.skin, mode: 'dark' },
    });
  });

  it('normalizeSettings({}) 等于默认设置', () => {
    expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('applyAppearance 的 Node 守卫', () => {
  it('没有 document 时安全返回（不抛错）', () => {
    expect(() => applyAppearance({ skin: 'a1-survey', mode: 'auto' })).not.toThrow();
  });
});
