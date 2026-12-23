/**
 * 命令菜单的数据与过滤单测（FR-71 / 外观）
 *
 * 列表内容与过滤是纯逻辑：分组顺序稳定、过滤大小写无关、空查询给全量、
 * 没命中给空数组；所有命令都已接入（wired + 类型化 action），不再有占位。
 */

import { describe, expect, it } from 'vitest';
import { DEFAULT_CARDS } from '../panels';
import { SKINS, SKIN_IDS } from '../../skins/registry';
import {
  APPEARANCE_MODES,
  APPEARANCE_MODE_LABELS,
  COMMANDS,
  COMMAND_GROUP_ICONS,
  commandGroupIcon,
  commandIcon,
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

  it('全部命令都已接入（wired + action），没有占位', () => {
    expect(COMMANDS.every((command) => command.wired)).toBe(true);
    expect(COMMANDS.every((command) => command.action !== undefined)).toBe(true);
    expect(unwiredCount()).toBe(0);
    // 10 外观 + 5 视图 + 4 场景 + 4 编辑 + 5 诊断 + 9 布局（重置 + 八个面板） = 37
    expect(COMMANDS).toHaveLength(37);
    expect(COMMANDS.filter((command) => command.group === '外观')).toHaveLength(
      SKINS.length + APPEARANCE_MODES.length + 1,
    );
    expect(COMMANDS.filter((command) => command.group === '视图')).toHaveLength(5);
    expect(COMMANDS.filter((command) => command.group === '场景')).toHaveLength(4);
    expect(COMMANDS.filter((command) => command.group === '编辑')).toHaveLength(4);
    expect(COMMANDS.filter((command) => command.group === '诊断')).toHaveLength(5);
    // 布局 = 重置 + 每个面板一条页签切换（八个面板）
    expect(COMMANDS.filter((command) => command.group === '布局')).toHaveLength(1 + DEFAULT_CARDS.length);
    expect(unwiredCount()).toBeLessThan(COMMANDS.length);
  });

  it('每条命令都带当前支持的动作类型（不会静默无反应）', () => {
    const kinds = new Set(COMMANDS.map((command) => command.action?.type));
    for (const kind of [
      'appearance.skin',
      'appearance.mode',
      'open-settings',
      'view.fit',
      'view.zoom',
      'view.zoom-reset',
      'view.toggle-snap',
      'scenario.presets',
      'scenario.new',
      'scenario.import',
      'scenario.export',
      'edit.undo',
      'edit.redo',
      'edit.select-all',
      'edit.delete-selection',
      'diag.run',
      'diag.clear-cache',
      'layout.reset',
      'layout.tab',
    ]) {
      expect(kinds.has(kind as never)).toBe(true);
    }
  });

  it('布局组包含八个面板的页签切换命令，覆盖全部 DEFAULT_CARDS（含矩阵与最近）', () => {
    const tabs = COMMANDS.filter((command) => command.action?.type === 'layout.tab');
    expect(tabs).toHaveLength(DEFAULT_CARDS.length);
    expect(tabs).toHaveLength(8);
    for (const card of DEFAULT_CARDS) {
      const command = COMMANDS.find((item) => item.id === `layout.tab.${card.id}`);
      expect(command).toMatchObject({
        group: '布局',
        wired: true,
        label: `面板：${card.title}`,
        action: { type: 'layout.tab', cardId: card.id },
      });
    }
    expect(COMMANDS.find((item) => item.id === 'layout.tab.matrix')).toMatchObject({
      label: '面板：矩阵',
      action: { type: 'layout.tab', cardId: 'matrix' },
    });
    expect(COMMANDS.find((item) => item.id === 'layout.tab.recent')).toMatchObject({
      label: '面板：最近',
      action: { type: 'layout.tab', cardId: 'recent' },
    });
  });

  it('每条命令与每个分组都有图标（分组图标齐全、未知分组有兜底）', () => {
    const groups = filterCommands('').map((section) => section.group);
    for (const group of groups) {
      expect(COMMAND_GROUP_ICONS[group]).toBeDefined();
      expect(commandGroupIcon(group)).toBe(COMMAND_GROUP_ICONS[group]);
    }
    expect(groups.sort()).toEqual(Object.keys(COMMAND_GROUP_ICONS).sort());
    for (const command of COMMANDS) {
      expect(typeof commandIcon(command)).toBe('string');
      expect(commandIcon(command).length).toBeGreaterThan(0);
    }
    expect(commandIcon(COMMANDS.find((item) => item.id === 'view.zoom-in')!)).toBe('zoom-in');
    expect(commandIcon(COMMANDS.find((item) => item.id === 'view.zoom-out')!)).toBe('zoom-out');
    expect(commandIcon(COMMANDS.find((item) => item.id === 'diag.dns')!)).toBe('dns');
    expect(commandIcon(COMMANDS.find((item) => item.id === 'layout.tab.matrix')!)).toBe('layout');
    // 未知动作 / 未知分组也有兜底图标
    expect(commandIcon({ id: 'x', label: 'x', group: '不存在', wired: false })).toBe('command');
    expect(commandGroupIcon('不存在')).toBe('command');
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
      // 面板 id 也含 diagnostics，命令面板的搜索是 id 子串命中
      'layout.tab.diagnostics',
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
    // 「场景」既命中场景组，也命中布局组的「面板：场景对比」
    expect(sections.map((section) => section.group)).toEqual(['场景', '布局']);
    expect(flattenCommands(sections).every((command) => command.label.includes('场景') || command.group === '场景')).toBe(true);
    const panelOnly = filterCommands('面板');
    expect(panelOnly.map((section) => section.group)).toEqual(['布局']);
    expect(flattenCommands(panelOnly)).toHaveLength(DEFAULT_CARDS.length);
    // 矩阵面板可按中文关键词命中（命令 id 与标签都含“矩阵”）
    expect(flattenCommands(filterCommands('矩阵')).map((c) => c.id)).toEqual(['layout.tab.matrix']);
    // 最近面板可按中文关键词命中
    expect(flattenCommands(filterCommands('最近')).map((c) => c.id)).toEqual(['layout.tab.recent']);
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
