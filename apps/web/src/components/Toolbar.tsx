/** 顶部工具栏：模式切换、线缆参数、场景读写 */

import { lazy, Suspense, useRef, useState } from 'react';
import { CABLE_SPECS, cableLabel } from '@toposmith/catalog';
import { encodeScenarioHash } from '../lib/share';
import type { CableType } from '@toposmith/schema';
import { GitHubIcon, Icon, uiIcon } from '../lib/icons';
import { REPO_URL } from '../lib/project';
import { selectionCount, useApp } from '../state/store';
import { Button, NumberInput, Select } from './ui';

/*
 * 三个弹窗只在打开时渲染：按需加载（React.lazy）能把它们从首屏 JS 里拆出去。
 * 皮肤系统新增了 12 套 token 的生成逻辑与外观选择器，首屏预算 600 kB 需要这条分割。
 * 打开弹窗时浏览器本地拉一个 chunk（局域网/本地几乎即时），不影响画布首屏。
 */
const AboutDialog = lazy(() => import('./AboutDialog').then((m) => ({ default: m.AboutDialog })));
const SettingsDialog = lazy(() =>
  import('./SettingsDialog').then((m) => ({ default: m.SettingsDialog })),
);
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

  const setLinkMode = useApp((s) => s.setLinkMode);
  const setCableDefaults = useApp((s) => s.setCableDefaults);
  const deleteSelection = useApp((s) => s.deleteSelection);
  const fitView = useApp((s) => s.fitView);
  const setViewport = useApp((s) => s.setViewport);
  const zoomAt = useApp((s) => s.zoomAt);
  const [presetOpen, setPresetOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const settingsOpen = useApp((s) => s.settingsOpen);
  const openSettings = useApp((s) => s.openSettings);
  const closeSettings = useApp((s) => s.closeSettings);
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
    const blob = new Blob([exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${scenario.id || 'toposmith'}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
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

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-900 px-3 py-2">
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
          className="flex items-center gap-2.5 rounded-lg border border-transparent px-2 py-1 text-left transition hover:border-slate-700 hover:bg-slate-800/60 active:bg-slate-800"
        >
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            width={26}
            height={26}
            className="shrink-0"
          />
          <span className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-tight text-slate-100">TopoSmith</span>
            <span className="text-[10px] text-slate-500">拓扑匠 · 网络拓扑推演器</span>
          </span>
        </button>
        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
          {scenario.name}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          active={linkMode}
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
        <span className="text-[10px] text-slate-500">米</span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!history.canUndo}
          onClick={undo}
          title={history.canUndo ? `撤销：${history.undoLabel ?? ''}（Ctrl+Z）` : '没有可撤销的操作'}
          className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon node={uiIcon('undo')} size={13} />
          撤销
        </button>
        <button
          type="button"
          disabled={!history.canRedo}
          onClick={redo}
          title={history.canRedo ? `重做：${history.redoLabel ?? ''}（Ctrl+Shift+Z / Ctrl+Y）` : '没有可重做的操作'}
          className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon node={uiIcon('redo')} size={13} />
          重做
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          onClick={deleteSelection}
          disabled={selectionCount(selection) === 0}
          variant="danger"
          title="删除选中的设备与线缆（Delete）"
        >
          删除选中{selectionCount(selection) > 0 ? `（${selectionCount(selection)}）` : ''}
        </Button>
        <Button
          active={snapEnabled}
          onClick={() => setSnapEnabled(!snapEnabled)}
          title="网格吸附（8 单位 + 节点对齐），按住 Alt 拖动可临时关闭"
        >
          网格吸附
        </Button>
        <Button onClick={fitView}>适应视图</Button>
        <Button onClick={() => zoomAt(1 / 1.2, 400, 300)} title="缩小">
          −
        </Button>
        <Button onClick={() => zoomAt(1.2, 400, 300)} title="放大">
          ＋
        </Button>
        <Button
          onClick={() => setViewport({ x: 40, y: 20, k: 1 })}
          title={`当前缩放 ${Math.round(viewport.k * 100)}%`}
        >
          复位
        </Button>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <Button
          onClick={() =>
            useApp
              .getState()
              .selectManyDevices(useApp.getState().world.ordered.map((device) => device.id))
          }
          title="全选设备（Ctrl/Cmd+A）"
        >
          全选
        </Button>
        <Button
          onClick={() => setPresetOpen(true)}
          title="载入一套预置场景（家庭 / 办公 / 机房 / 光接入 / 园区，会覆盖当前拓扑）"
        >
          预置场景
        </Button>
        <Button onClick={clearScenario} title="清空当前拓扑">
          清空
        </Button>
        <Button onClick={download}>导出</Button>
        <Button onClick={() => fileInputRef.current?.click()}>导入</Button>
        <Button
          onClick={() => void share()}
          disabled={sharing}
          title="把当前场景压缩进链接并复制（只存浏览器 hash，不上传服务器；大场景会超限）"
        >
          {sharing ? '生成中…' : '分享'}
        </Button>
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
        <span className="mx-0.5 h-5 w-px bg-slate-800" aria-hidden />
        {/* 用户设置：外观（Skin）与无线动画（FR-86） */}
        <button
          type="button"
          onClick={openSettings}
          title="用户设置（外观与无线连接动画）"
          aria-label="用户设置"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-700 text-slate-300 transition hover:border-sky-500 hover:text-sky-300"
        >
          <Icon node={uiIcon('settings')} size={16} />
        </button>
        {/* 顶栏最右侧：GitHub 图标按钮，指向 git 远端对应的仓库 */}
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer noopener"
          title="在 GitHub 上查看源码（Crequency/TopoSmith）"
          aria-label="GitHub 仓库"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-700 text-slate-300 transition hover:border-sky-500 hover:text-sky-300"
        >
          <GitHubIcon size={16} />
        </a>
      </div>

      {presetOpen && (
        <Suspense fallback={null}>
          <PresetDialog onClose={() => setPresetOpen(false)} />
        </Suspense>
      )}
      {aboutOpen && (
        <Suspense fallback={null}>
          <AboutDialog onClose={() => setAboutOpen(false)} />
        </Suspense>
      )}
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsDialog onClose={closeSettings} />
        </Suspense>
      )}
    </header>
  );
}

/** 供检查器复用：线缆类型下拉的选项文本 */
export function cableTypeLabel(type: CableType): string {
  return cableLabel(type);
}
