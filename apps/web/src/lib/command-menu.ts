/**
 * 命令菜单的**内容与过滤**（纯数据 + 纯函数，FR-71）
 *
 * 所有命令都已接入（`wired: true` + 类型化 `action`）：外观（六套皮肤、三种模式、
 * 打开设置）、视图、场景、编辑、诊断，以及布局（重置 + 八个面板的页签切换）。
 * 每个 action 都由命令面板调用真实 store / 浏览器动作；`wired` 字段保留是为了
 * 兼容旧调用与测试，不再存在占位命令。
 *
 * 分组与命名按**用户的动作**来（外观 / 视图 / 场景 / 编辑 / 诊断 / 布局），
 * 与 VSCode 的"动词 + 对象"一致；过滤是大小写无关的子串匹配
 * （不做拼音与模糊匹配：中文用户的输入就是中文，模糊匹配只会带来惊喜式的误命中）。
 */

import { SKINS, type AppearanceMode, type SkinId } from '../skins/registry';
import { DEFAULT_CARDS } from './panels';
import type { UiIconName } from './icons';

/** 命令面板要执行的动作（全部是真实动作；面板据此调用 store / 浏览器 API） */
export type MenuCommandAction =
  | { type: 'appearance.skin'; skin: SkinId }
  | { type: 'appearance.mode'; mode: AppearanceMode }
  | { type: 'open-settings' }
  | { type: 'view.fit' }
  | { type: 'view.zoom'; factor: number }
  | { type: 'view.zoom-reset' }
  | { type: 'view.toggle-snap' }
  | { type: 'scenario.presets' }
  | { type: 'scenario.new' }
  | { type: 'scenario.import' }
  | { type: 'scenario.export' }
  | { type: 'edit.undo' }
  | { type: 'edit.redo' }
  | { type: 'edit.select-all' }
  | { type: 'edit.delete-selection' }
  | { type: 'diag.run'; kind: 'ping' | 'trace' | 'bandwidth' | 'dns' }
  | { type: 'diag.clear-cache' }
  | { type: 'layout.reset' }
  | { type: 'layout.tab'; cardId: string };

export interface MenuCommand {
  id: string;
  label: string;
  /** 分组（显示为一节的小标题） */
  group: string;
  /** 真实快捷键（键帽展示用；面板只是把它显示出来，不负责绑定） */
  shortcut?: string[];
  /** 是否已经接入实现（当前全部为 true；保留字段兼容读取方） */
  wired: boolean;
  /** 要执行的真实动作 */
  action?: MenuCommandAction;
}

/** 三种模式的固定顺序与中文名（设置弹窗与命令面板共用，避免两处各写一份） */
export const APPEARANCE_MODES: readonly AppearanceMode[] = ['auto', 'light', 'dark'];

export const APPEARANCE_MODE_LABELS: Record<AppearanceMode, string> = {
  auto: '跟随系统',
  light: '浅色',
  dark: '深色',
};

export const COMMANDS: MenuCommand[] = [
  // 外观：已接入。皮肤按注册表顺序，模式按 跟随系统 → 浅色 → 深色；标签带中文关键词便于搜索
  ...SKINS.map(
    (skin): MenuCommand => ({
      id: `appearance.skin.${skin.id}`,
      label: `皮肤：${skin.label}`,
      group: '外观',
      wired: true,
      action: { type: 'appearance.skin', skin: skin.id },
    }),
  ),
  ...APPEARANCE_MODES.map(
    (mode): MenuCommand => ({
      id: `appearance.mode.${mode}`,
      label: `模式：${APPEARANCE_MODE_LABELS[mode]}`,
      group: '外观',
      wired: true,
      action: { type: 'appearance.mode', mode },
    }),
  ),
  {
    id: 'appearance.open-settings',
    label: '打开设置…',
    group: '外观',
    wired: true,
    action: { type: 'open-settings' },
  },
  { id: 'view.fit', label: '适应视图', group: '视图', wired: true, action: { type: 'view.fit' } },
  {
    id: 'view.zoom-in',
    label: '放大',
    group: '视图',
    shortcut: ['+'],
    wired: true,
    action: { type: 'view.zoom', factor: 1.2 },
  },
  {
    id: 'view.zoom-out',
    label: '缩小',
    group: '视图',
    shortcut: ['-'],
    wired: true,
    action: { type: 'view.zoom', factor: 1 / 1.2 },
  },
  {
    id: 'view.zoom-reset',
    label: '复位缩放（100%）',
    group: '视图',
    wired: true,
    action: { type: 'view.zoom-reset' },
  },
  {
    id: 'view.snap',
    label: '切换网格吸附',
    group: '视图',
    wired: true,
    action: { type: 'view.toggle-snap' },
  },
  {
    id: 'scenario.presets',
    label: '预置场景…',
    group: '场景',
    wired: true,
    action: { type: 'scenario.presets' },
  },
  {
    id: 'scenario.new',
    label: '新建空场景',
    group: '场景',
    wired: true,
    action: { type: 'scenario.new' },
  },
  {
    id: 'scenario.import',
    label: '导入场景…',
    group: '场景',
    wired: true,
    action: { type: 'scenario.import' },
  },
  {
    id: 'scenario.export',
    label: '导出场景',
    group: '场景',
    wired: true,
    action: { type: 'scenario.export' },
  },
  {
    id: 'edit.undo',
    label: '撤销',
    group: '编辑',
    shortcut: ['mod', 'Z'],
    wired: true,
    action: { type: 'edit.undo' },
  },
  {
    id: 'edit.redo',
    label: '重做',
    group: '编辑',
    shortcut: ['mod', '⇧', 'Z'],
    wired: true,
    action: { type: 'edit.redo' },
  },
  {
    id: 'edit.select-all',
    label: '全选设备',
    group: '编辑',
    shortcut: ['mod', 'A'],
    wired: true,
    action: { type: 'edit.select-all' },
  },
  {
    id: 'edit.delete',
    label: '删除选中',
    group: '编辑',
    shortcut: ['Delete'],
    wired: true,
    action: { type: 'edit.delete-selection' },
  },
  { id: 'diag.ping', label: '运行可达性诊断', group: '诊断', wired: true, action: { type: 'diag.run', kind: 'ping' } },
  { id: 'diag.trace', label: '运行数据包链路', group: '诊断', wired: true, action: { type: 'diag.run', kind: 'trace' } },
  { id: 'diag.bandwidth', label: '运行通讯速度', group: '诊断', wired: true, action: { type: 'diag.run', kind: 'bandwidth' } },
  { id: 'diag.dns', label: '运行 DNS 解析路径', group: '诊断', wired: true, action: { type: 'diag.run', kind: 'dns' } },
  { id: 'diag.clear-cache', label: '清空 DNS 缓存', group: '诊断', wired: true, action: { type: 'diag.clear-cache' } },
  { id: 'layout.reset', label: '重置侧栏布局', group: '布局', wired: true, action: { type: 'layout.reset' } },
  // 八个面板的页签切换：卡片在左 / 右哪一侧，setActiveTab 就切哪一侧的当前页
  ...DEFAULT_CARDS.map(
    (card): MenuCommand => ({
      id: `layout.tab.${card.id}`,
      label: `面板：${card.title}`,
      group: '布局',
      wired: true,
      action: { type: 'layout.tab', cardId: card.id },
    }),
  ),
];

/** 分组标题左侧的小图标（命令面板的六组，与 GROUP_ORDER 对应） */
export const COMMAND_GROUP_ICONS: Record<string, UiIconName> = {
  外观: 'appearance',
  视图: 'view',
  场景: 'scenario',
  编辑: 'edit',
  诊断: 'diagnose',
  布局: 'layout',
};

/** 分组图标；未知分组退回通用的命令图标（不渲染空占位） */
export function commandGroupIcon(group: string): UiIconName {
  return COMMAND_GROUP_ICONS[group] ?? 'command';
}

/**
 * 每条命令左侧的图标：按**真实动作**派生（而不是在 COMMANDS 里逐条重复一份 icon 字段），
 * 这样以后新增命令只要动作类型落在已知集合里，图标就自动跟上；未知动作退回分组图标。
 */
export function commandIcon(command: MenuCommand): UiIconName {
  const action = command.action;
  switch (action?.type) {
    case 'appearance.skin':
      return 'appearance';
    case 'appearance.mode':
      return 'mode';
    case 'open-settings':
      return 'settings';
    case 'view.fit':
      return 'maximize';
    case 'view.zoom':
      return action.factor >= 1 ? 'zoom-in' : 'zoom-out';
    case 'view.zoom-reset':
      return 'replay';
    case 'view.toggle-snap':
      return 'snap';
    case 'scenario.presets':
      return 'scenario';
    case 'scenario.new':
      return 'scenario-new';
    case 'scenario.import':
      return 'scenario-import';
    case 'scenario.export':
      return 'scenario-export';
    case 'edit.undo':
      return 'undo';
    case 'edit.redo':
      return 'redo';
    case 'edit.select-all':
      return 'select-all';
    case 'edit.delete-selection':
      return 'delete';
    case 'diag.run':
      return action.kind === 'dns' ? 'dns' : 'diagnose';
    case 'diag.clear-cache':
      return 'clear';
    case 'layout.reset':
      return 'replay';
    case 'layout.tab':
      return 'layout';
    default:
      return commandGroupIcon(command.group);
  }
}

export interface CommandSection {
  group: string;
  commands: MenuCommand[];
}

/** 分组顺序：按"用得多的类别"排，而不是按 id 字典序 */
const GROUP_ORDER = ['外观', '视图', '场景', '编辑', '诊断', '布局'];

/**
 * 过滤并分组。
 *
 * 空查询 → 全量（面板刚打开时应当能看到"这里有哪些命令"）；
 * 有查询 → 只保留命中项，并丢掉空分组。
 */
export function filterCommands(query: string, commands: MenuCommand[] = COMMANDS): CommandSection[] {
  const needle = query.trim().toLowerCase();
  const hit = needle.length === 0
    ? commands
    : commands.filter(
        (command) =>
          command.label.toLowerCase().includes(needle) ||
          command.id.toLowerCase().includes(needle) ||
          command.group.includes(needle),
      );

  const sections = new Map<string, MenuCommand[]>();
  for (const command of hit) {
    const list = sections.get(command.group);
    if (list) list.push(command);
    else sections.set(command.group, [command]);
  }

  return [...sections.entries()]
    .sort((a, b) => {
      const ai = GROUP_ORDER.indexOf(a[0]);
      const bi = GROUP_ORDER.indexOf(b[0]);
      return (ai === -1 ? GROUP_ORDER.length : ai) - (bi === -1 ? GROUP_ORDER.length : bi);
    })
    .map(([group, list]) => ({ group, commands: list }));
}

/** 扁平化后的顺序：键盘上下移动走的就是它 */
export function flattenCommands(sections: CommandSection[]): MenuCommand[] {
  return sections.flatMap((section) => section.commands);
}

/** 未接入的命令数（保留给测试 / 未来扩展；当前应为 0） */
export function unwiredCount(commands: MenuCommand[] = COMMANDS): number {
  return commands.filter((command) => !command.wired).length;
}
