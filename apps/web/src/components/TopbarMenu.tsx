/**
 * 顶栏「更多」多级菜单（Issue #8 方向 1：顶栏右侧折叠）
 *
 * 顶栏右侧原先平铺 7 个按钮（全选 / 预置场景 / 清空 / 导出 / 导入 / 分享 / GitHub），
 * 在 1024–1600 宽度下把品牌、连线参数、编辑与视图控件挤到换行。这里把它们收进一个
 * 两级菜单：顶层是「场景 / 编辑 / 帮助」，每个顶层项展开一个子菜单；齿轮设置入口单独保留。
 *
 * 交互（WAI-ARIA menu button 惯例）：
 *  · 触发按钮 aria-haspopup="menu" / aria-expanded；菜单 role="menu"，项 role="menuitem"；
 *  · 顶层项与子菜单触发器都有 aria-haspopup / aria-expanded，子菜单 role="menu"；
 *  · 键盘：↑↓（Home/End）在项间移动，→ 打开子菜单并聚焦第一项，← 关闭子菜单并回到父项，
 *    Enter/Space 激活，Esc 只关闭最深一层（子菜单打开时先关子菜单，否则关整个菜单并还焦点）；
 *  · 鼠标：悬浮顶层项展开子菜单，点击顶层项也能展开并聚焦；点击菜单外关闭；
 *  · 关闭菜单（Esc / 选择一项 / Tab）后焦点回到触发按钮；
 *  · 子菜单向**左**展开：菜单贴着顶栏右缘，向左展开保证 1024 宽度下不溢出视口。
 *
 * 所有图标来自 `lib/icons.ts`（Lucide），GitHub 标记复用 `GitHubIcon`（填充式品牌图形）。
 */

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { GitHubIcon, Icon, uiIcon, type UiIconName } from '../lib/icons';

export interface TopbarMenuItem {
  id: string;
  label: string;
  /** Lucide 图标名；'github' 渲染 GitHub 品牌标记 */
  icon?: UiIconName | 'github';
  /** 右侧补充说明（快捷键、当前状态等） */
  hint?: string;
  disabled?: boolean;
  /** 外链项：渲染成 <a role="menuitem">，保留原生 href / 新标签页行为 */
  href?: string;
  onSelect?: () => void;
  /** 有 items 就是子菜单触发器，否则是叶子命令 */
  items?: TopbarMenuItem[];
}

export function TopbarMenu({
  items,
  label = '更多操作',
  title = '更多操作（场景、编辑、帮助）',
}: {
  items: TopbarMenuItem[];
  /** 触发按钮的无障碍名称（默认「更多操作」） */
  label?: string;
  title?: string;
}) {
  const baseId = useId();
  const menuId = `${baseId}-menu`;
  const [open, setOpen] = useState(false);
  const [activeSubmenu, setActiveSubmenu] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  /** 所有菜单项的 DOM 引用：顶层项用 id，子菜单项用 `父 id/子 id` */
  const itemRefs = useRef(new Map<string, HTMLElement>());
  /** 菜单打开后要聚焦的方向（键盘打开时聚焦第一项 / 最后一项） */
  const pendingFocusRef = useRef<'first' | 'last' | null>(null);
  /** 子菜单挂载后要聚焦它的父 id（键盘 → / Enter 打开时） */
  const pendingSubFocusRef = useRef<string | null>(null);

  const iconNode = (icon: TopbarMenuItem['icon']) => {
    if (icon === 'github') return <GitHubIcon size={14} />;
    if (!icon) return null;
    return <Icon node={uiIcon(icon)} size={14} />;
  };

  const focusableIds = (list: TopbarMenuItem[] | undefined, prefix = ''): string[] =>
    (list ?? [])
      .filter((item) => !item.disabled)
      .map((item) => (prefix ? `${prefix}/${item.id}` : item.id));

  const focusItem = (key: string) => {
    itemRefs.current.get(key)?.focus();
  };

  const focusFirstSubmenuItem = (parentId: string) => {
    const parent = items.find((item) => item.id === parentId);
    const first = focusableIds(parent?.items, parentId)[0];
    if (first) focusItem(first);
  };

  const openSubmenu = (parentId: string, focusFirst: boolean) => {
    if (activeSubmenu === parentId) {
      if (focusFirst) focusFirstSubmenuItem(parentId);
      return;
    }
    pendingSubFocusRef.current = focusFirst ? parentId : null;
    setActiveSubmenu(parentId);
  };

  const closeMenu = (restoreFocus = true) => {
    setOpen(false);
    setActiveSubmenu(null);
    pendingFocusRef.current = null;
    pendingSubFocusRef.current = null;
    if (restoreFocus) triggerRef.current?.focus();
  };

  const openMenu = (focus: 'first' | 'last' = 'first') => {
    pendingFocusRef.current = focus;
    setActiveSubmenu(null);
    setOpen(true);
  };

  /** 打开菜单后把焦点送进菜单（键盘与点击都遵循同一套焦点模型） */
  useEffect(() => {
    if (!open) return;
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    const ids = focusableIds(items);
    const target = pending === 'first' ? ids[0] : ids[ids.length - 1];
    if (target) focusItem(target);
    // items 是调用方每次渲染新建的数组：这里只希望在 open 变化时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** 子菜单渲染后聚焦它的第一项（键盘 → / Enter 打开时） */
  useEffect(() => {
    if (!open || !activeSubmenu) return;
    if (pendingSubFocusRef.current !== activeSubmenu) return;
    pendingSubFocusRef.current = null;
    focusFirstSubmenuItem(activeSubmenu);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeSubmenu]);

  /** 点击菜单外关闭 */
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (root && !root.contains(event.target as Node)) {
        setOpen(false);
        setActiveSubmenu(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  /** Esc 只关最深一层；Tab 关闭菜单并把焦点还给触发按钮 */
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (activeSubmenu) {
          const parent = activeSubmenu;
          setActiveSubmenu(null);
          pendingSubFocusRef.current = null;
          focusItem(parent);
        } else {
          closeMenu(true);
        }
      } else if (event.key === 'Tab') {
        event.preventDefault();
        closeMenu(true);
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeSubmenu]);

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      if (open) {
        const ids = focusableIds(items);
        const target = event.key === 'ArrowDown' ? ids[0] : ids[ids.length - 1];
        if (target) focusItem(target);
      } else {
        openMenu(event.key === 'ArrowDown' ? 'first' : 'last');
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === ' ' || event.key === 'Enter') {
      // 只拦住画布的全局键盘（空格平移）；按钮的原生激活不拦
      event.stopPropagation();
    }
  };

  const onTopLevelKeyDown = (event: ReactKeyboardEvent<HTMLElement>, item: TopbarMenuItem) => {
    const key = event.key;
    const ids = focusableIds(items);
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      event.preventDefault();
      if (ids.length === 0) return;
      const at = ids.indexOf(item.id);
      let next: number;
      if (key === 'Home') next = 0;
      else if (key === 'End') next = ids.length - 1;
      else if (key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % ids.length;
      else next = at < 0 ? ids.length - 1 : (at - 1 + ids.length) % ids.length;
      focusItem(ids[next]!);
      return;
    }
    if (key === 'ArrowRight' && item.items?.length) {
      event.preventDefault();
      openSubmenu(item.id, true);
      return;
    }
    if (key === 'ArrowLeft' && activeSubmenu) {
      event.preventDefault();
      setActiveSubmenu(null);
      pendingSubFocusRef.current = null;
    }
  };

  const onSubmenuKeyDown = (
    event: ReactKeyboardEvent<HTMLElement>,
    parent: TopbarMenuItem,
    item: TopbarMenuItem,
  ) => {
    const key = event.key;
    const ids = focusableIds(parent.items, parent.id);
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      event.preventDefault();
      if (ids.length === 0) return;
      const current = `${parent.id}/${item.id}`;
      const at = ids.indexOf(current);
      let next: number;
      if (key === 'Home') next = 0;
      else if (key === 'End') next = ids.length - 1;
      else if (key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % ids.length;
      else next = at < 0 ? ids.length - 1 : (at - 1 + ids.length) % ids.length;
      focusItem(ids[next]!);
      return;
    }
    if (key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      setActiveSubmenu(null);
      pendingSubFocusRef.current = null;
      focusItem(parent.id);
    }
  };

  const register = (key: string) => (element: HTMLElement | null) => {
    if (element) itemRefs.current.set(key, element);
    else itemRefs.current.delete(key);
  };

  const itemClass =
    'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-ink-200 transition hover:bg-primary-500/15 hover:text-primary-100 focus:bg-primary-500/20 focus:text-primary-100 focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-200';
  const iconClass = 'flex size-4 shrink-0 items-center justify-center text-ink-400';

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title={title}
        onClick={() => {
          if (open) closeMenu(true);
          else openMenu('first');
        }}
        onKeyDown={onTriggerKeyDown}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition ${
          open
            ? 'border-primary-500 text-primary-300'
            : 'border-line-700 text-ink-300 hover:border-primary-500 hover:text-primary-300'
        }`}
      >
        <Icon node={uiIcon('more')} size={16} />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="更多操作菜单"
          data-topbar-menu
          onKeyDown={(event) => {
            // 菜单内按键不交给画布全局键盘（空格平移 / Delete 删除 / Ctrl+A 全选等）
            event.stopPropagation();
          }}
          className="absolute top-full right-0 z-40 mt-1 flex w-60 flex-col rounded-lg border border-line-700 bg-surface-900 p-1 shadow-2xl"
        >
          {items.map((item, index) => {
            const hasSubmenu = Boolean(item.items?.length);
            const expanded = hasSubmenu && activeSubmenu === item.id;
            const submenuId = `${baseId}-sub-${item.id}`;
            return (
              <div key={item.id} className="flex flex-col">
                {index > 0 && <span role="separator" aria-hidden className="my-1 h-px bg-line-800" />}
                <div
                  className="relative"
                  onPointerEnter={() => {
                    if (item.disabled) return;
                    if (hasSubmenu) openSubmenu(item.id, false);
                    else setActiveSubmenu(null);
                  }}
                >
                  <button
                    ref={register(item.id)}
                    type="button"
                    role="menuitem"
                    data-menu-item={item.id}
                    aria-haspopup={hasSubmenu ? 'menu' : undefined}
                    aria-expanded={hasSubmenu ? expanded : undefined}
                    aria-controls={expanded ? submenuId : undefined}
                    aria-disabled={item.disabled || undefined}
                    disabled={item.disabled}
                    tabIndex={-1}
                    onKeyDown={(event) => onTopLevelKeyDown(event, item)}
                    onClick={() => {
                      if (item.disabled) return;
                      if (hasSubmenu) {
                        // 顶层项不直接触发动作：点击只展开子菜单（悬浮已展开时保持不变）
                        openSubmenu(item.id, true);
                        return;
                      }
                      closeMenu(true);
                      item.onSelect?.();
                    }}
                    className={itemClass}
                  >
                    <span className={iconClass}>{iconNode(item.icon)}</span>
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.hint && (
                      <span className="shrink-0 text-[10px] text-ink-500">{item.hint}</span>
                    )}
                    {hasSubmenu && (
                      <Icon node={uiIcon('chevron-left')} size={13} className="shrink-0 text-ink-500" />
                    )}
                  </button>

                  {hasSubmenu && expanded && (
                    <div
                      className="absolute top-0 right-full z-50 pr-1"
                      onPointerEnter={() => {
                        if (!item.disabled) openSubmenu(item.id, false);
                      }}
                    >
                      <div
                        id={submenuId}
                        role="menu"
                        aria-label={item.label}
                        data-topbar-submenu={item.id}
                        className="flex w-60 flex-col rounded-lg border border-line-700 bg-surface-900 p-1 shadow-2xl"
                      >
                        {(item.items ?? []).map((sub) => {
                          const key = `${item.id}/${sub.id}`;
                          const disabled = Boolean(sub.disabled);
                          if (sub.href) {
                            return (
                              <a
                                key={sub.id}
                                ref={register(key)}
                                role="menuitem"
                                data-menu-item={sub.id}
                                href={sub.href}
                                target="_blank"
                                rel="noreferrer noopener"
                                aria-disabled={disabled || undefined}
                                tabIndex={-1}
                                onClick={() => {
                                  if (disabled) return;
                                  closeMenu(true);
                                }}
                                onKeyDown={(event) => onSubmenuKeyDown(event, item, sub)}
                                className={itemClass}
                              >
                                <span className={iconClass}>{iconNode(sub.icon)}</span>
                                <span className="min-w-0 flex-1 truncate">{sub.label}</span>
                                {sub.hint && (
                                  <span className="shrink-0 text-[10px] text-ink-500">
                                    {sub.hint}
                                  </span>
                                )}
                              </a>
                            );
                          }
                          return (
                            <button
                              key={sub.id}
                              ref={register(key)}
                              type="button"
                              role="menuitem"
                              data-menu-item={sub.id}
                              disabled={disabled}
                              aria-disabled={disabled || undefined}
                              tabIndex={-1}
                              onClick={() => {
                                if (disabled) return;
                                closeMenu(true);
                                sub.onSelect?.();
                              }}
                              onKeyDown={(event) => onSubmenuKeyDown(event, item, sub)}
                              className={itemClass}
                            >
                              <span className={iconClass}>{iconNode(sub.icon)}</span>
                              <span className="min-w-0 flex-1 truncate">{sub.label}</span>
                              {sub.hint && (
                                <span className="shrink-0 text-[10px] text-ink-500">{sub.hint}</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
