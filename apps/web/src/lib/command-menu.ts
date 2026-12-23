/**
 * 命令菜单的**内容与过滤**（纯数据 + 纯函数，FR-71）
 *
 * 列表里既有**已接入**的命令，也有**占位**（`wired: false`）：
 *  · 已接入：外观（六套皮肤、三种模式、打开设置，`action` 携带要执行的动作），
 *    由命令面板真正执行并给出提示；
 *  · 占位：视图 / 场景 / 编辑 / 诊断 / 布局，点下去不会执行任何操作，界面上如实标注"未接入"。
 *    面板里放"点了没反应"的假命令比留一句"未接入"更糟 —— 那是骗人，所以只放确实接好的。
 *
 * 分组与命名按**用户的动作**来（外观 / 视图 / 场景 / 编辑 / 诊断 / 布局），
 * 与 VSCode 的"动词 + 对象"一致；过滤是大小写无关的子串匹配
 * （不做拼音与模糊匹配：中文用户的输入就是中文，模糊匹配只会带来惊喜式的误命中）。
 */

import { SKINS, type AppearanceMode, type SkinId } from '../skins/registry';

/** 已接入命令要执行的动作（命令面板据此调用 store；占位命令没有 action） */
export type MenuCommandAction =
  | { type: 'appearance.skin'; skin: SkinId }
  | { type: 'appearance.mode'; mode: AppearanceMode }
  | { type: 'open-settings' };

export interface MenuCommand {
  id: string;
  label: string;
  /** 分组（显示为一节的小标题） */
  group: string;
  /** 真实快捷键（键帽展示用；面板只是把它显示出来，不负责绑定） */
  shortcut?: string[];
  /** 是否已经接入实现（外观命令已接入；视图 / 场景 / 编辑 / 诊断 / 布局仍是占位） */
  wired: boolean;
  /** 已接入命令的动作；占位命令没有 */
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
  { id: 'view.fit', label: '适应视图', group: '视图', wired: false },
  { id: 'view.zoom-in', label: '放大', group: '视图', shortcut: ['+'], wired: false },
  { id: 'view.zoom-out', label: '缩小', group: '视图', shortcut: ['-'], wired: false },
  { id: 'view.zoom-reset', label: '复位缩放（100%）', group: '视图', wired: false },
  { id: 'view.snap', label: '切换网格吸附', group: '视图', wired: false },
  { id: 'scenario.presets', label: '预置场景…', group: '场景', wired: false },
  { id: 'scenario.new', label: '新建空场景', group: '场景', wired: false },
  { id: 'scenario.import', label: '导入场景…', group: '场景', wired: false },
  { id: 'scenario.export', label: '导出场景', group: '场景', wired: false },
  { id: 'edit.undo', label: '撤销', group: '编辑', shortcut: ['mod', 'Z'], wired: false },
  { id: 'edit.redo', label: '重做', group: '编辑', shortcut: ['mod', '⇧', 'Z'], wired: false },
  { id: 'edit.select-all', label: '全选设备', group: '编辑', shortcut: ['mod', 'A'], wired: false },
  { id: 'edit.delete', label: '删除选中', group: '编辑', shortcut: ['Delete'], wired: false },
  { id: 'diag.ping', label: '运行可达性诊断', group: '诊断', wired: false },
  { id: 'diag.trace', label: '运行数据包链路', group: '诊断', wired: false },
  { id: 'diag.bandwidth', label: '运行通讯速度', group: '诊断', wired: false },
  { id: 'diag.dns', label: '运行 DNS 解析路径', group: '诊断', wired: false },
  { id: 'diag.clear-cache', label: '清空 DNS 缓存', group: '诊断', wired: false },
  { id: 'layout.reset', label: '重置侧栏布局', group: '布局', wired: false },
  { id: 'layout.collapse-all', label: '折叠全部卡片', group: '布局', wired: false },
  { id: 'layout.expand-all', label: '展开全部卡片', group: '布局', wired: false },
];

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

/** 未接入的命令数（面板底部据此给出提示；全部接入后提示自动消失） */
export function unwiredCount(commands: MenuCommand[] = COMMANDS): number {
  return commands.filter((command) => !command.wired).length;
}
