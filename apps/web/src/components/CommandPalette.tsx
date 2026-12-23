/**
 * 命令菜单（FR-71）
 *
 * `Ctrl/Cmd + Shift + P` 打开 —— 与 VSCode 同一个快捷键（mac 上是 ⌘⇧P）。
 * 所有命令都已接入：皮肤 / 模式 / 设置、视图、场景、编辑、诊断、布局；
 * 选中后真正调用 store 或浏览器 I/O，并在必要时给出提示。
 *
 * 交互按 VSCode 的习惯来，几条容易漏的：
 *  · 打开即聚焦输入框，Esc 关闭并把焦点还给打开它的地方；
 *  · ↑/↓ 在**扁平后的列表**上移动高亮（跨分组连续，不是分组内循环）；
 *  · 高亮项滚进视野（键盘用户看不到高亮等于没有高亮）；
 *  · 再按一次 ⌘⇧P 关闭（切换语义），点遮罩也关。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  APPEARANCE_MODE_LABELS,
  filterCommands,
  flattenCommands,
  type MenuCommand,
  type MenuCommandAction,
} from '../lib/command-menu';
import { Icon, uiIcon } from '../lib/icons';
import { downloadScenarioJson, pickScenarioJsonFile } from '../lib/scenario-io';
import { skinMetaOf } from '../skins/registry';
import { selectionCount, useApp } from '../state/store';

/** 与 ShortcutDialog 同一套平台判断：mac 上显示 ⌘ */
const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const mod = isMac ? '⌘' : 'Ctrl';

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex min-w-[1.5rem] items-center justify-center rounded border border-slate-600 border-b-2 border-b-slate-500 bg-slate-800 px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
      {children}
    </kbd>
  );
}

export function CommandPalette() {
  const open = useApp((s) => s.paletteOpen);
  const close = useApp((s) => s.closePalette);
  const showToast = useApp((s) => s.showToast);
  const setAppearance = useApp((s) => s.setAppearance);
  const openSettings = useApp((s) => s.openSettings);

  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const sections = useMemo(() => filterCommands(query), [query]);
  const flat = useMemo(() => flattenCommands(sections), [sections]);

  // 每次打开都是"干净的一次调用"：清空查询、高亮第一项、聚焦输入框
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  // 查询变了：高亮回到第一项（否则会停在一个不存在的位置上）
  useEffect(() => {
    setActive(0);
  }, [query]);

  // 高亮项滚进视野
  useEffect(() => {
    if (!open) return;
    const element = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    element?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  if (!open) return null;

  /** 执行命令：调用真实 store / 浏览器 I/O，关闭面板并给出结果提示 */
  const runAction = (action: MenuCommandAction, label: string) => {
    const state = useApp.getState();
    /** 居中缩放锚点：与工具栏的 400×300 固定值不同，这里以画布中心为准 */
    const centerX = state.canvasSize.width / 2;
    const centerY = state.canvasSize.height / 2;
    switch (action.type) {
      case 'appearance.skin':
        setAppearance({ skin: action.skin });
        close();
        showToast(`外观：${skinMetaOf(action.skin).label}`, 'info');
        break;
      case 'appearance.mode':
        setAppearance({ mode: action.mode });
        close();
        showToast(`外观模式：${APPEARANCE_MODE_LABELS[action.mode]}`, 'info');
        break;
      case 'open-settings':
        close();
        openSettings();
        showToast('已打开用户设置', 'info');
        break;
      case 'view.fit':
        close();
        state.fitView();
        showToast('已适应视图', 'info');
        break;
      case 'view.zoom':
        close();
        state.zoomAt(action.factor, centerX, centerY);
        showToast(action.factor >= 1 ? '已放大' : '已缩小', 'info');
        break;
      case 'view.zoom-reset':
        close();
        state.zoomAt(1 / state.viewport.k, centerX, centerY);
        showToast('缩放已复位到 100%', 'info');
        break;
      case 'view.toggle-snap': {
        const next = !state.snapEnabled;
        state.setSnapEnabled(next);
        close();
        showToast(`网格吸附已${next ? '开启' : '关闭'}`, 'info');
        break;
      }
      case 'scenario.presets':
        close();
        state.openPresetDialog();
        break;
      case 'scenario.new':
        close();
        state.clearScenario();
        break;
      case 'scenario.import':
        close();
        void (async () => {
          const text = await pickScenarioJsonFile();
          if (text === null) return;
          const error = state.importJson(text);
          if (error) showToast(`导入失败：\n${error}`, 'error');
        })();
        break;
      case 'scenario.export':
        close();
        downloadScenarioJson(state.exportJson(), state.scenario.id || 'toposmith');
        showToast('已导出场景 JSON。', 'info');
        break;
      case 'edit.undo':
        close();
        state.undo();
        break;
      case 'edit.redo':
        close();
        state.redo();
        break;
      case 'edit.select-all': {
        const ids = state.world.ordered.map((device) => device.id);
        close();
        state.selectManyDevices(ids);
        showToast(`已全选 ${ids.length} 台设备`, ids.length > 0 ? 'info' : 'warn');
        break;
      }
      case 'edit.delete-selection':
        close();
        if (selectionCount(state.selection) === 0) {
          showToast('没有选中的设备或线缆。', 'warn');
        } else {
          state.deleteSelection();
        }
        break;
      case 'diag.run':
        close();
        state.runDiag(action.kind);
        if (useApp.getState().diag.result) showToast(`已运行：${label}`, 'info');
        break;
      case 'diag.clear-cache':
        close();
        state.clearDnsCache();
        break;
      case 'layout.reset':
        close();
        state.resetLayout();
        showToast('已重置侧栏布局', 'info');
        break;
      case 'layout.tab':
        close();
        state.setActiveTab(action.cardId);
        showToast(`已切换到：${label.replace(/^面板：/, '')}`, 'info');
        break;
    }
  };

  const activate = (command: MenuCommand | undefined) => {
    if (!command) return;
    if (command.action) {
      runAction(command.action, command.label);
      return;
    }
    showToast(`「${command.label}」没有可执行的动作`, 'warn');
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flat.length > 0) setActive((index) => (index + 1) % flat.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flat.length > 0) setActive((index) => (index - 1 + flat.length) % flat.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(Math.max(0, flat.length - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      activate(flat[active]);
    }
  };

  let cursor = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-[10vh] backdrop-blur-sm"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="命令菜单"
        className="flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-900 shadow-2xl"
        onKeyDown={onKeyDown}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-slate-800 px-3 py-2.5">
          <Icon node={uiIcon('search')} size={14} className="shrink-0 text-slate-500" />
          <span aria-hidden className="shrink-0 font-mono text-xs text-sky-400">
            &gt;
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            aria-label="命令搜索"
            placeholder="输入命令名称…"
            onChange={(event) => setQuery(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-xs text-slate-100 outline-none placeholder:text-slate-500"
          />
          <span className="flex shrink-0 items-center gap-1" title="再按一次可关闭">
            <Kbd>{mod}</Kbd>
            <Kbd>⇧</Kbd>
            <Kbd>P</Kbd>
          </span>
        </div>

        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-1">
          {flat.length === 0 ? (
            <p className="px-3 py-6 text-center text-[11px] text-slate-500">
              没有匹配「{query.trim()}」的命令
            </p>
          ) : (
            sections.map((section) => (
              <section key={section.group} className="flex flex-col py-0.5">
                <h3 className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {section.group}
                </h3>
                {section.commands.map((command) => {
                  cursor += 1;
                  const index = cursor;
                  const isActive = index === active;
                  return (
                    <button
                      key={command.id}
                      type="button"
                      data-command-id={command.id}
                      data-active={isActive}
                      onMouseMove={() => setActive(index)}
                      onClick={() => activate(command)}
                      className={`flex items-center gap-2 px-3 py-1.5 text-left text-[11px] transition ${
                        isActive ? 'bg-sky-500/20 text-slate-100' : 'text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{command.label}</span>
                      {/* 所有命令都已接入，不再显示「未接入」占位徽标 */}
                      {command.shortcut && (
                        <span className="flex shrink-0 items-center gap-0.5">
                          {command.shortcut.map((key) => (
                            <Kbd key={key}>{key === 'mod' ? mod : key}</Kbd>
                          ))}
                        </span>
                      )}
                    </button>
                  );
                })}
              </section>
            ))
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-800 px-3 py-1.5 text-[10px] text-slate-500">
          <span>↑↓ 选择 · Enter 执行 · Esc 关闭</span>
          <span className="shrink-0">{flat.length} 条命令</span>
        </footer>
      </div>
    </div>
  );
}
