/** 顶部工具栏：模式切换、线缆参数、场景读写 */

import { lazy, Suspense, useRef, useState } from 'react';
import { CABLE_SPECS, cableLabel } from '@toposmith/catalog';
import { encodeScenarioHash } from '../lib/share';
import { downloadScenarioJson } from '../lib/scenario-io';
import type { CableType } from '@toposmith/schema';
import { Icon, uiIcon } from '../lib/icons';
import { REPO_URL } from '../lib/project';
import { selectionCount, useApp } from '../state/store';
import type { TopbarMenuItem } from './TopbarMenu';
import { Button, NumberInput, Select } from './ui';

/*
 * 两个弹窗只在打开时渲染：按需加载（React.lazy）能把它们从首屏 JS 里拆出去。
 * 皮肤系统新增了 12 套 token 的生成逻辑与外观选择器，首屏预算 600 kB 需要这条分割。
 * 打开弹窗时浏览器本地拉一个 chunk（局域网/本地几乎即时），不影响画布首屏。
 * 设置页由 App 按需加载（SettingsPage），不再从这里挂一个弹窗。
 */
const AboutDialog = lazy(() => import('./AboutDialog').then((m) => ({ default: m.AboutDialog })));
const TopbarMenu = lazy(() => import('./TopbarMenu').then((m) => ({ default: m.TopbarMenu })));
const PresetDialog = lazy(() =>
  import('./PresetDialog').then((m) => ({ default: m.PresetDialog })),
);

export function Toolbar() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scenario = useApp((s) => s.scenario);
  const linkMode = useApp((s) => s.linkMode);
  const linkDraft = useApp((s) => s.linkDraft);
  const cableDefaults = useApp((s) => s.cableDefaults);
  const selection = useApp((s) => s.selection);
  const viewport = useApp((s) => s.viewport);
  const history = useApp((s) => s.history);
  const snapEnabled = useApp((s) => s.snapEnabled);
  const deviceCount = useApp((s) => s.world.ordered.length);

  const setLinkMode = useApp((s) => s.setLinkMode);
  const setCableDefaults = useApp((s) => s.setCableDefaults);
  const deleteSelection = useApp((s) => s.deleteSelection);
  const fitView = useApp((s) => s.fitView);
  const setViewport = useApp((s) => s.setViewport);
  const zoomAt = useApp((s) => s.zoomAt);
  const [sharing, setSharing] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const openSettings = useApp((s) => s.openSettings);
  const openSite = useApp((s) => s.openSite);
  const presetOpen = useApp((s) => s.presetOpen);
  const openPresetDialog = useApp((s) => s.openPresetDialog);
  const closePresetDialog = useApp((s) => s.closePresetDialog);
  const clearScenario = useApp((s) => s.clearScenario);
  const exportJson = useApp((s) => s.exportJson);
  const importJson = useApp((s) => s.importJson);
  const showToast = useApp((s) => s.showToast);
  const setSnapEnabled = useApp((s) => s.setSnapEnabled);
  const undo = useApp((s) => s.undo);
  const redo = useApp((s) => s.redo);

  const cableOptions = CABLE_SPECS.filter((spec) => spec.family !== 'wireless').map((spec) => ({
    value: spec.type,
    label: spec.alias ? `${spec.label}（俗称 ${spec.alias}）` : spec.label,
  }));

  const download = () => {
    downloadScenarioJson(exportJson(), scenario.id || 'toposmith');
    showToast('已导出场景 JSON。', 'info');
  };

  const upload = async (file: File) => {
    const text = await file.text();
    const error = importJson(text);
    if (error) showToast(`导入失败：\n${error}`, 'error');
  };

  /**
   * 分享链接（FR-24）：把场景压进 URL hash 并复制到剪贴板。
   *
   * 链接里是完整拓扑 —— 拿到链接的人就能看到全部设备与配置，所以 toast 里明说这一点。
   * 大场景（如 810 台 IDC）会超过 32 KB 上限，此时引导用户改用「导出」。
   */
  const share = async () => {
    setSharing(true);
    try {
      const encoded = await encodeScenarioHash(scenario);
      if (!encoded.ok) {
        showToast(encoded.error, 'warn');
        return;
      }
      const url =
        window.location.origin +
        window.location.pathname +
        window.location.search +
        encoded.hash;
      try {
        await navigator.clipboard.writeText(url);
        showToast(
          `分享链接已复制（${Math.round(encoded.chars / 1024)} KB）。注意：链接包含完整拓扑内容。`,
          'info',
        );
      } catch {
        // 剪贴板不可用（非安全上下文 / 权限被拒）时退回可复制的输入框
        window.prompt('复制下面的分享链接（包含完整拓扑内容）：', url);
      }
    } finally {
      setSharing(false);
    }
  };

  const selectAll = () => {
    const state = useApp.getState();
    state.selectManyDevices(state.world.ordered.map((device) => device.id));
  };

  /*
   * 顶栏右侧折叠菜单（Issue #8 方向 1）：原平铺的 全选 / 预置场景 / 清空 / 导出 / 导入 / 分享 /
   * GitHub 收进「场景 / 编辑 / 帮助」三级两组；齿轮设置入口保留在顶栏最右。
   * 帮助项跳到全页设置的对应分类（openSettings('shortcuts' | 'about')），与齿轮入口同一套
   * 设置页内容；品牌按钮仍打开模态 AboutDialog（行为不变）。
   */
  const menuItems: TopbarMenuItem[] = [
    {
      id: 'scenario',
      label: '场景',
      icon: 'scenario',
      items: [
        { id: 'presets', label: '预置场景…', icon: 'scenario', onSelect: openPresetDialog },
        { id: 'clear', label: '清空拓扑', icon: 'delete', onSelect: clearScenario },
        {
          id: 'import',
          label: '导入场景…',
          icon: 'scenario-import',
          onSelect: () => fileInputRef.current?.click(),
        },
        { id: 'export', label: '导出场景', icon: 'scenario-export', onSelect: download },
        {
          id: 'share',
          label: '分享链接',
          icon: 'share',
          disabled: sharing,
          onSelect: () => void share(),
        },
      ],
    },
    {
      id: 'edit',
      label: '编辑',
      icon: 'edit',
      items: [
        {
          id: 'select-all',
          label: '全选设备',
          icon: 'select-all',
          hint: 'Ctrl/Cmd+A',
          disabled: deviceCount === 0,
          onSelect: selectAll,
        },
      ],
    },
    {
      id: 'help',
      label: '帮助',
      icon: 'help',
      items: [
        {
          id: 'shortcuts',
          label: '快捷键',
          icon: 'keyboard',
          onSelect: () => openSettings('shortcuts'),
        },
        {
          id: 'about',
          label: '关于 TopoSmith',
          icon: 'info',
          onSelect: () => openSettings('about'),
        },
        { id: 'github', label: 'GitHub 源码', icon: 'github', href: REPO_URL },
      ],
    },
  ];

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line-800 bg-surface-900 px-3 py-2">
      <div className="flex items-center gap-2">
        {/*
          品牌区做成**大号按钮**：点开"关于"。
          标识与 favicon 同一份矢量来源（BASE_URL 而非绝对路径 —— GitHub Pages 是子路径）。
          场景名放在按钮外面：它是状态显示，不该跟着一起变成可点区域。
        */}
        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          title="关于 TopoSmith（版本、许可、源码、在线试用）"
          className="flex items-center gap-2.5 rounded-lg border border-transparent px-2 py-1 text-left transition hover:border-line-700 hover:bg-surface-800/60 active:bg-surface-800"
        >
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            width={26}
            height={26}
            className="shrink-0"
          />
          <span className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-tight text-ink-100">TopoSmith</span>
            <span className="text-[10px] text-ink-500">拓扑匠 · 网络拓扑推演器</span>
          </span>
        </button>
        <span className="rounded bg-surface-800 px-2 py-0.5 text-[11px] text-ink-300">
          {scenario.name}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          active={linkMode}
          icon="link"
          onClick={() => setLinkMode(!linkMode)}
          title="连线模式：点击设备底部的端口方块选择两端"
        >
          {linkMode ? (linkDraft ? '选择目标端口…' : '选择起点端口…') : '连线'}
        </Button>
        <Select<CableType>
          value={cableDefaults.type}
          options={cableOptions}
          disabled={linkMode}
          onChange={(type) => setCableDefaults({ type })}
        />
        <div className="w-20">
          <NumberInput
            value={cableDefaults.lengthM}
            min={0}
            step={1}
            disabled={linkMode}
            onChange={(lengthM) => setCableDefaults({ lengthM })}
          />
        </div>
        <span className="text-[10px] text-ink-500">米</span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!history.canUndo}
          onClick={undo}
          title={history.canUndo ? `撤销：${history.undoLabel ?? ''}（Ctrl+Z）` : '没有可撤销的操作'}
          className="flex items-center gap-1 rounded-md border border-line-700 bg-surface-800 px-2 py-1.5 text-xs font-medium text-ink-100 transition hover:bg-surface-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon node={uiIcon('undo')} size={13} />
          撤销
        </button>
        <button
          type="button"
          disabled={!history.canRedo}
          onClick={redo}
          title={history.canRedo ? `重做：${history.redoLabel ?? ''}（Ctrl+Shift+Z / Ctrl+Y）` : '没有可重做的操作'}
          className="flex items-center gap-1 rounded-md border border-line-700 bg-surface-800 px-2 py-1.5 text-xs font-medium text-ink-100 transition hover:bg-surface-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon node={uiIcon('redo')} size={13} />
          重做
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          icon="delete"
          onClick={deleteSelection}
          disabled={selectionCount(selection) === 0}
          variant="danger"
          title="删除选中的设备与线缆（Delete）"
        >
          删除选中{selectionCount(selection) > 0 ? `（${selectionCount(selection)}）` : ''}
        </Button>
        <Button
          active={snapEnabled}
          icon="snap"
          onClick={() => setSnapEnabled(!snapEnabled)}
          title="网格吸附（8 单位 + 节点对齐），按住 Alt 拖动可临时关闭"
        >
          网格吸附
        </Button>
        <Button icon="maximize" onClick={fitView}>
          适应视图
        </Button>
        <Button
          icon="zoom-out"
          ariaLabel="缩小"
          onClick={() => zoomAt(1 / 1.2, 400, 300)}
          title="缩小"
        />
        <Button
          icon="zoom-in"
          ariaLabel="放大"
          onClick={() => zoomAt(1.2, 400, 300)}
          title="放大"
        />
        <Button
          icon="reset-view"
          onClick={() => setViewport({ x: 40, y: 20, k: 1 })}
          title={`当前缩放 ${Math.round(viewport.k * 100)}%`}
        >
          复位
        </Button>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
            event.target.value = '';
          }}
        />
        {/* 3D 空间入口（Issue #12）：全页工作区由 App 按需加载，不改动 2D 拓扑与命令数量 */}
        <button
          type="button"
          data-site-trigger
          onClick={openSite}
          title="3D 空间"
          aria-label="打开 3D 空间"
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-primary-500/60 bg-primary-500/10 px-2.5 py-1.5 text-xs font-medium text-primary-200 transition hover:border-primary-400 hover:bg-primary-500/20"
        >
          <Icon node={uiIcon('site')} size={13} className="shrink-0" />
          3D 空间
        </button>
        <span className="mx-0.5 h-5 w-px bg-surface-800" aria-hidden />
        {/* 用户设置：打开全页设置（App 按需加载 SettingsPage；默认落在「外观」） */}
        <button
          type="button"
          data-settings-trigger
          onClick={() => openSettings()}
          title="用户设置（外观、交互与快捷键等）"
          aria-label="用户设置"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line-700 text-ink-300 transition hover:border-primary-500 hover:text-primary-300"
        >
          <Icon node={uiIcon('settings')} size={16} />
        </button>
        {/* 顶栏最右：多级「更多操作」菜单（场景 / 编辑 / 帮助）；按需加载，守住首屏预算 */}
        <Suspense fallback={null}>
          <TopbarMenu items={menuItems} />
        </Suspense>
      </div>

      {presetOpen && (
        <Suspense fallback={null}>
          <PresetDialog onClose={closePresetDialog} />
        </Suspense>
      )}
      {aboutOpen && (
        <Suspense fallback={null}>
          <AboutDialog onClose={() => setAboutOpen(false)} />
        </Suspense>
      )}
    </header>
  );
}

/** 供检查器复用：线缆类型下拉的选项文本 */
export function cableTypeLabel(type: CableType): string {
  return cableLabel(type);
}
