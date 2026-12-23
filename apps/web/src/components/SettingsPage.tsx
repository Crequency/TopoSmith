/**
 * 全页设置（FR-87 重构，Issue #8 方向 2）
 *
 * 设置不再是一个居中的弹窗，而是铺满工作区的独立页面：
 *   · 左侧二级导航 —— 外观 / 交互与动画 / 快捷键 / 常规 / 关于，图标 + 选中态，
 *     键盘可 Tab + Enter 切换，`aria-current="page"` 标出当前项；
 *   · 右侧内容区 —— 当前分类摊开成一节，各节组件与旧弹窗共享同一份实现
 *     （AppearanceSettings / WirelessAnimationSettings / ShortcutPanel / AboutPanel）；
 *   · 顶栏 —— 「返回工作区」+ 关闭按钮 + Esc 提示；Esc 与返回都调用 store 的
 *     closeSettings（与旧弹窗的 openSettings / closeSettings 语义一致）。
 *
 * 设置页本身由 App 按需加载（React.lazy）：外观选择器、关于与快捷键内容都不进首屏包。
 * 页面挂载时把焦点移到「返回工作区」；关闭后由 App 把焦点还给工具栏的齿轮按钮。
 *
 * 分类顺序：外观是默认项（工具栏齿轮与命令菜单的「打开设置…」都落到这里）。
 * 「常规」放版本 / 存储信息与全局「恢复默认设置」—— 恢复默认只改使用偏好，
 * 不碰拓扑、侧栏布局与最近设备。
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { Icon, uiIcon, type UiIconName } from '../lib/icons';
import { APP_VERSION } from '../lib/project';
import { useApp, type SettingsSection } from '../state/store';
import { AboutPanel } from './AboutDialog';
import { AppearanceSettings } from './AppearanceSettings';
import { GeneralSettings } from './GeneralSettings';
import { ShortcutPanel } from './ShortcutDialog';
import { WirelessAnimationSettings } from './WirelessAnimationSettings';

/** 左侧导航的一项：分类 id 与 store 的 SettingsSection 一一对应 */
export interface SettingsSectionMeta {
  id: SettingsSection;
  label: string;
  /** 侧栏里的一行小字摘要（lg 及以上显示） */
  summary: string;
  /** 标题旁的小号英文标签，沿用界面里的双语标注习惯 */
  latin: string;
  icon: UiIconName;
  /** 内容区标题下的一句话说明 */
  description: string;
}

export const SETTINGS_SECTIONS: readonly SettingsSectionMeta[] = [
  {
    id: 'appearance',
    label: '外观',
    summary: '皮肤与浅 / 深模式',
    latin: 'SKIN',
    icon: 'appearance',
    description:
      '六套设计语言 × 浅 / 深模式。切换即时生效，只保存在本机；不写入场景文件或分享链接，画布的几何、物理与布局都不变，Logo 为 Gate。',
  },
  {
    id: 'interaction',
    label: '交互与动画',
    summary: '无线信号动画',
    latin: 'INTERACTION',
    icon: 'animation',
    description:
      '无线连接动画由提供无线接入的那台设备决定。这里决定统一覆盖所有无线设备，还是遵照每台设备自己的设置。',
  },
  {
    id: 'shortcuts',
    label: '快捷键',
    summary: '按键与鼠标操作',
    latin: 'KEYBOARD',
    icon: 'command',
    description: '画布与面板的常用按键、鼠标操作和快捷键。画布右下角「?」打开的是同一份说明。',
  },
  {
    id: 'general',
    label: '常规',
    summary: '存储、版本与恢复默认',
    latin: 'GENERAL',
    icon: 'settings',
    description: '版本与本地存储信息，以及把使用偏好恢复为默认值。',
  },
  {
    id: 'about',
    label: '关于',
    summary: '版本、许可与源码',
    latin: 'ABOUT',
    icon: 'help',
    description: 'TopoSmith 是什么、版本与许可、源码与在线试用地址，以及你的数据去了哪里。',
  },
];

export function SettingsPage({ onClose }: { onClose: () => void }): ReactNode {
  const section = useApp((s) => s.settingsSection);
  const setSettingsSection = useApp((s) => s.setSettingsSection);
  const backRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLElement>(null);

  const active = SETTINGS_SECTIONS.find((item) => item.id === section) ?? SETTINGS_SECTIONS[0]!;

  // 打开即把焦点移到「返回工作区」：键盘用户 Tab 即可进入导航，Esc 随时退出。
  useEffect(() => {
    backRef.current?.focus();
  }, []);

  // Esc 关闭设置页（与旧弹窗一致）。画布此时未挂载，没有其它 Esc 监听会抢。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // 切换分类回到内容顶部：上一节的滚动位置对新一节没有意义。
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [active.id]);

  return (
    <div
      data-settings-page
      data-settings-current={active.id}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface-950 text-ink-100"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-line-800 bg-surface-900 px-3 py-2.5 sm:gap-4 sm:px-5">
        <button
          ref={backRef}
          type="button"
          onClick={onClose}
          title="返回工作区（Esc）"
          className="group flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-line-700 bg-surface-800/60 px-2.5 text-xs font-medium text-ink-200 transition hover:border-primary-500 hover:text-primary-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          <Icon
            node={uiIcon('chevron-right')}
            size={14}
            className="rotate-180 text-ink-500 transition group-hover:text-primary-300"
          />
          <span className="hidden sm:inline">返回工作区</span>
          <span className="sm:hidden">返回</span>
        </button>

        <span className="h-6 w-px shrink-0 bg-surface-800" aria-hidden="true" />

        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-700 bg-surface-950/50 text-primary-400"
          >
            <Icon node={uiIcon('settings')} size={16} />
          </span>
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate text-sm leading-tight font-semibold text-ink-100">设置</h1>
            <span className="hidden truncate text-[10px] leading-tight text-ink-500 sm:block">
              偏好即时生效 · 仅保存在本机浏览器
            </span>
          </div>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1.5 text-[10px] text-ink-500 md:flex">
            <kbd className="inline-flex h-5 min-w-[1.6rem] items-center justify-center rounded border border-line-600 border-b-2 border-b-line-500 bg-surface-800 px-1.5 font-mono text-[10px] font-semibold text-ink-300">
              Esc
            </kbd>
            返回工作区
          </span>
          <button
            type="button"
            onClick={onClose}
            title="关闭设置（Esc）"
            aria-label="关闭设置"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-line-700 text-ink-400 transition hover:border-line-500 hover:bg-surface-800 hover:text-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          >
            <span aria-hidden="true" className="text-sm leading-none">
              ✕
            </span>
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav
          aria-label="设置分类"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-line-800 bg-surface-900/60 p-2 md:w-56 md:flex-col md:gap-1.5 md:overflow-y-auto md:border-b-0 md:border-r md:p-3 lg:w-64 lg:p-4"
        >
          <div className="hidden px-2 pb-1 text-[10px] font-semibold tracking-wider text-ink-500 uppercase md:block">
            设置分类
          </div>
          {SETTINGS_SECTIONS.map((item) => {
            const selected = item.id === active.id;
            return (
              <button
                key={item.id}
                type="button"
                data-settings-section={item.id}
                aria-current={selected ? 'page' : undefined}
                onClick={() => setSettingsSection(item.id)}
                className={`group flex shrink-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                  selected
                    ? 'border-primary-500/60 bg-primary-500/10 text-primary-100'
                    : 'border-transparent text-ink-300 hover:border-line-800 hover:bg-surface-800/60 hover:text-ink-100'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                    selected
                      ? 'border-primary-500/50 bg-primary-500/15 text-primary-300'
                      : 'border-line-800 bg-surface-950/40 text-ink-400 group-hover:text-ink-200'
                  }`}
                >
                  <Icon node={uiIcon(item.icon)} size={15} />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-xs font-semibold whitespace-nowrap">{item.label}</span>
                  <span className="hidden text-[10px] whitespace-nowrap text-ink-500 lg:block">
                    {item.summary}
                  </span>
                </span>
              </button>
            );
          })}

          <div className="mt-auto hidden flex-col gap-1 border-t border-line-800 px-2 pt-3 md:flex">
            <span className="text-[10px] leading-relaxed text-ink-500">
              偏好与拓扑分开保存，换场景不会丢。
            </span>
            <span className="font-mono text-[10px] text-ink-500">v{APP_VERSION}</span>
          </div>
        </nav>

        <main ref={contentRef} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 sm:px-8 sm:py-7">
            <section aria-labelledby={`settings-${active.id}-title`} className="flex flex-col gap-5">
              <header className="flex flex-col gap-1.5 border-b border-line-800 pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id={`settings-${active.id}-title`}
                    className="text-lg font-bold tracking-tight text-ink-100"
                  >
                    {active.label}
                  </h2>
                  <span className="rounded border border-line-800 bg-surface-900/60 px-1.5 py-px text-[10px] font-medium tracking-wider text-ink-500 uppercase">
                    {active.latin}
                  </span>
                </div>
                <p className="max-w-2xl text-[11px] leading-relaxed text-ink-400">
                  {active.description}
                </p>
              </header>

              {active.id === 'appearance' && <AppearanceSettings />}
              {active.id === 'interaction' && <WirelessAnimationSettings />}
              {active.id === 'shortcuts' && <ShortcutPanel />}
              {active.id === 'general' && <GeneralSettings />}
              {active.id === 'about' && <AboutPanel />}
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
