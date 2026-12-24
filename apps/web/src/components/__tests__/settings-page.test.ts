/**
 * 全页设置的分类表（FR-87 重构）
 *
 * 分类是左侧二级导航与 store 之间的契约：顺序、默认项、图标与说明都由这张表决定。
 * 这里只测纯数据（不渲染组件），防止以后加分类时漏掉导航项或默认项漂移。
 */

import { describe, expect, it } from 'vitest';
import { uiIcon } from '../../lib/icons';
import { DEFAULT_SETTINGS_SECTION } from '../../state/store';
import { SETTINGS_SECTIONS } from '../SettingsPage';

describe('设置页分类表', () => {
  it('五类按固定顺序排列，默认分类是「外观」且排在第一位', () => {
    expect(SETTINGS_SECTIONS.map((item) => item.id)).toEqual([
      'appearance',
      'interaction',
      'shortcuts',
      'general',
      'about',
    ]);
    expect(SETTINGS_SECTIONS[0]?.id).toBe(DEFAULT_SETTINGS_SECTION);
    expect(SETTINGS_SECTIONS[0]?.label).toBe('外观');
  });

  it('每项都有唯一的 id、标题、摘要、英文标签、图标与说明', () => {
    expect(new Set(SETTINGS_SECTIONS.map((item) => item.id)).size).toBe(SETTINGS_SECTIONS.length);
    for (const item of SETTINGS_SECTIONS) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.summary.length).toBeGreaterThan(0);
      expect(item.latin.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(10);
      // uiIcon 对未知图标名会返回 undefined：这条同时守住图标名都是已注册的
      expect(uiIcon(item.icon)).toBeDefined();
    }
  });
});
