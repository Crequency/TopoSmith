/**
 * 命令菜单的数据与过滤单测（FR-71 / 外观）
 *
 * 列表内容与过滤是纯逻辑：分组顺序稳定、过滤大小写无关、空查询给全量、
 * 没命中给空数组；外观命令已接入（wired + 带类型化 action），其余命令仍是占位。
 */

import { describe, expect, it } from 'vitest';
import { SKINS, SKIN_IDS } from '../../skins/registry';
import {
  APPEARANCE_MODES,
  APPEARANCE_MODE_LABELS,
  COMMANDS,
  filterCommands,
  flattenCommands,
  unwiredCount,
  type MenuCommand,
} from '../command-menu';

/** 命令的 action 类型只用于测试里的窄化，独立成函数避免在 expect 里写长条件 */
function actionOf(command: MenuCommand | undefined) {
  return command?.action;
}

function skinIdsInOrder() {
  return COMMANDS.flatMap((command) => {
    const action = actionOf(command);
    return action?.type === 'appearance.skin' ? [action.skin] : [];
  });
}

function modesInOrder() {
  return COMMANDS.flatMap((command) => {
    const action = actionOf(command);
    return action?.type === 'appearance.mode' ? [action.mode] : [];
  });
}

describe('命令菜单数据', () => {
  it('命令 id 唯一，标签与分组都不为空', () => {
    const ids = COMMANDS.map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const command of COMMANDS) {
      expect(command.label.length).toBeGreaterThan(1);
      expect(command.group.length).toBeGreaterThan(0);
    }
  });

  it('外观命令全部已接入（wired + action），其余命令仍是未接入占位', () => {
    const appearance = COMMANDS.filter((command) => command.group === '外观');
    const placeholders = COMMANDS.filter((command) => command.group !== '外观');

    expect(appearance).toHaveLength(SKINS.length + APPEARANCE_MODES.length + 1);
    expect(appearance.every((command) => command.wired)).toBe(true);
    expect(appearance.every((command) => command.action !== undefined)).toBe(true);

    expect(placeholders.length).toBeGreaterThan(0);
    expect(placeholders.every((command) => !command.wired)).toBe(true);
    expect(placeholders.every((command) => command.action === undefined)).toBe(true);

    expect(unwiredCount()).toBe(placeholders.length);
    expect(unwiredCount()).toBe(COMMANDS.length - appearance.length);
    expect(unwiredCount()).toBeLessThan(COMMANDS.length);
  });

  it('已接入命令都必须带 action（不会出现“已接入却点了没反应”）', () => {
    for (const command of COMMANDS) {
      if (command.wired) expect(command.action).toBeDefined();
    }
  });

  it('六条皮肤命令按注册表顺序，并携带对应的 skin id', () => {
    expect(skinIdsInOrder()).toEqual([...SKIN_IDS]);
    for (const skin of SKINS) {
      const command = COMMANDS.find((item) => item.id === `appearance.skin.${skin.id}`);
      expect(command?.group).toBe('外观');
      expect(command?.wired).toBe(true);
      expect(command?.label).toContain(skin.label);
      expect(command?.action).toEqual({ type: 'appearance.skin', skin: skin.id });
    }
  });

  it('三条模式命令按 跟随系统 → 浅色 → 深色，并携带对应的 mode', () => {
    expect(APPEARANCE_MODES).toEqual(['auto', 'light', 'dark']);
    expect(modesInOrder()).toEqual([...APPEARANCE_MODES]);
    for (const mode of APPEARANCE_MODES) {
      const command = COMMANDS.find((item) => item.id === `appearance.mode.${mode}`);
      expect(command?.group).toBe('外观');
      expect(command?.wired).toBe(true);
      expect(command?.label).toContain(APPEARANCE_MODE_LABELS[mode]);
      expect(command?.action).toEqual({ type: 'appearance.mode', mode });
    }
  });

  it('“打开设置…” 在 外观 组、已接入、动作是 open-settings', () => {
    expect(COMMANDS.find((command) => command.id === 'appearance.open-settings')).toMatchObject({
      label: '打开设置…',
      group: '外观',
      wired: true,
      action: { type: 'open-settings' },
    });
  });
});

describe('命令过滤与分组', () => {
  it('空查询返回全部，且分组按固定顺序排列（外观在最前）', () => {
    const sections = filterCommands('');
    expect(flattenCommands(sections)).toHaveLength(COMMANDS.length);
    expect(sections.map((section) => section.group)).toEqual([
      '外观',
      '视图',
      '场景',
      '编辑',
      '诊断',
      '布局',
    ]);
  });

  it('大小写无关的子串匹配：中文标签、英文 id、分组名都能命中', () => {
    expect(flattenCommands(filterCommands('撤销')).map((c) => c.id)).toEqual(['edit.undo']);
    expect(flattenCommands(filterCommands('DIAG')).map((c) => c.id)).toEqual([
      'diag.ping',
      'diag.trace',
      'diag.bandwidth',
      'diag.dns',
      'diag.clear-cache',
    ]);
    expect(flattenCommands(filterCommands('视图')).length).toBeGreaterThanOrEqual(5);
    // 英文 id 前缀：外观组全部命中
    const byId = flattenCommands(filterCommands('APPEARANCE'));
    expect(byId).toHaveLength(SKINS.length + APPEARANCE_MODES.length + 1);
    expect(byId.every((command) => command.group === '外观')).toBe(true);
  });

  it('外观命令可用中文关键词搜索：外观 / 皮肤 / 模式 / 设置', () => {
    const appearance = filterCommands('外观');
    expect(appearance).toHaveLength(1);
    expect(appearance[0]!.group).toBe('外观');
    expect(appearance[0]!.commands).toHaveLength(SKINS.length + APPEARANCE_MODES.length + 1);

    expect(flattenCommands(filterCommands('皮肤')).map((c) => c.id)).toEqual(
      SKIN_IDS.map((id) => `appearance.skin.${id}`),
    );
    expect(flattenCommands(filterCommands('模式')).map((c) => c.id)).toEqual(
      APPEARANCE_MODES.map((mode) => `appearance.mode.${mode}`),
    );
    expect(flattenCommands(filterCommands('设置')).map((c) => c.id)).toEqual([
      'appearance.open-settings',
    ]);
  });

  it('皮肤名与模式名可搜索：A1 / 机架 / 浅色 / 深色 / 跟随系统', () => {
    expect(flattenCommands(filterCommands('A1')).map((c) => c.id)).toEqual([
      'appearance.skin.a1-survey',
    ]);
    expect(flattenCommands(filterCommands('机架')).map((c) => c.id)).toEqual([
      'appearance.skin.b2-rackface',
    ]);
    expect(flattenCommands(filterCommands('浅色')).map((c) => c.id)).toEqual([
      'appearance.mode.light',
    ]);
    expect(flattenCommands(filterCommands('深色')).map((c) => c.id)).toEqual([
      'appearance.mode.dark',
    ]);
    expect(flattenCommands(filterCommands('跟随系统')).map((c) => c.id)).toEqual([
      'appearance.mode.auto',
    ]);
  });

  it('没有命中时返回空（而不是退回全量）', () => {
    expect(filterCommands('这个词不存在')).toEqual([]);
    expect(flattenCommands(filterCommands('这个词不存在'))).toEqual([]);
  });

  it('命中项所在分组会被保留，空分组被丢掉', () => {
    const sections = filterCommands('场景');
    expect(sections).toHaveLength(1);
    expect(sections[0]!.group).toBe('场景');
  });

  it('自定义命令集也能用（将来接入真命令时替换数据源即可）', () => {
    const custom: MenuCommand[] = [
      { id: 'a', label: '适应视图', group: '视图', wired: true },
      { id: 'b', label: '导出场景', group: '场景', wired: true },
    ];
    expect(flattenCommands(filterCommands('', custom)).map((c) => c.id)).toEqual(['a', 'b']);
    expect(unwiredCount(custom)).toBe(0);
  });
});
