/**
 * 3D 空间工作区（Issue #12）
 *
 * 全页工作区：打开时铺满窗口，替代工具栏 / 2D 画布 / 两侧栏（与设置页同一套全页模式）。
 * App 按需加载本组件，Three.js 只在打开空间模式时进入浏览器；关闭后 2D 拓扑与视图原样恢复。
 *
 * 分工（见 contract.ts）：
 *  · 本组件（shell）持有视图模式、工具、选中元素、信号显示开关，以及 store 里的空间层编辑；
 *  · SiteScene 只负责 Three.js 渲染与指针交互，通过 onAddWall / onAddObstacle / onAddDevice / onMoveDevice / onSelect 回调上报；
 *  · 设备 3D 落位与 2D 布局位置独立；增删设备走与 2D 相同的逻辑 action（拓扑双向同步）；
 *  · 无线链路估算来自引擎 measureSiteWireless(world, site)：只读，不改变 2D 关联与覆盖判定。
 *
 * 键盘：Delete/Backspace 删除选中墙体/障碍物/设备（设备走逻辑删除并同步 2D）；Esc 退出（画布在拖拽草稿期间会先消费 Esc 取消草稿）；
 * 输入框 / 下拉框内不抢 Delete 与 Esc。关闭后由 App 把焦点还给工具栏的「3D 空间」入口。
 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import {
  DEVICE_KIND_LABEL,
  SITE_MATERIALS,
  SITE_MATERIAL_IDS,
  SITE_OBSTACLE_KIND_LABEL,
  emptySite,
  type CableType,
  type DeviceKind,
  type SiteMaterialId,
  type SiteObstacleKind,
} from '@toposmith/schema';
import {
  SITE_WIRELESS_NOTES,
  measureSiteWireless,
  type SignalQuality,
  type SiteWirelessPath,
} from '@toposmith/anvil';
import { DEVICE_TEMPLATES, cableLabel } from '@toposmith/catalog';
import { Icon, deviceIcon, uiIcon, type UiIconName } from '../../lib/icons';
import { useApp } from '../../state/store';
import { Field, NumberInput, Select } from '../ui';
import { SiteScene } from './SiteScene';
import { deviceSitePosition } from './scene-geometry';
import type { SiteSelection, SiteTool, SiteViewMode } from './contract';
import { SITE_TEMPLATES, type SiteTemplateKey } from './templates';

/* ────────────────────────────── 元数据 ────────────────────────────── */

interface SiteToolMeta {
  id: SiteTool;
  label: string;
  icon: UiIconName;
  title: string;
}

const SITE_TOOLS: readonly SiteToolMeta[] = [
  {
    id: 'select',
    label: '选择',
    icon: 'site-select',
    title: '选择：点击墙体或障碍物查看属性（3D 视图下也可点选）',
  },
  {
    id: 'device',
    label: '设备',
    icon: 'site-device',
    title: '设备：在平面视图点击放置一个逻辑设备（与 2D 共用同一设备集合，3D 落位独立）',
  },
  {
    id: 'wall',
    label: '墙体',
    icon: 'site-wall',
    title: '墙体：在平面视图按住拖拽画一段墙（0.5 m 网格吸附）',
  },
  {
    id: 'shelf',
    label: '货架',
    icon: 'site-shelf',
    title: '货架：在平面视图拖出一个矩形货架（默认 2.0 × 0.6 × 2.0 m，金属）',
  },
  {
    id: 'rack',
    label: '机柜',
    icon: 'site-rack',
    title: '机柜：在平面视图拖出一个机柜（默认 0.8 × 0.8 × 2.0 m，金属）',
  },
  {
    id: 'block',
    label: '方块',
    icon: 'site-block',
    title: '方块：在平面视图拖出一个方块障碍物（默认高 1.2 m，混凝土）',
  },
];

const VIEW_MODES: readonly { id: SiteViewMode; label: string; icon: UiIconName; title: string }[] = [
  { id: 'plan', label: '平面', icon: 'site-plan', title: '平面视图：俯视画墙、放置障碍物与选中元素' },
  { id: '3d', label: '3D', icon: 'site-3d', title: '3D 视图：环绕查看空间、设备与无线波束' },
];

const QUALITY_META: Record<SignalQuality, { label: string; className: string }> = {
  excellent: { label: '极佳', className: 'border-success-500/40 bg-success-500/10 text-success-300' },
  good: { label: '良好', className: 'border-primary-500/40 bg-primary-500/10 text-primary-200' },
  fair: { label: '一般', className: 'border-warning-500/40 bg-warning-500/10 text-warning-200' },
  weak: { label: '较弱', className: 'border-danger-500/40 bg-danger-500/10 text-danger-300' },
};

const OBSTACLE_TOOL_META: Record<SiteObstacleKind, { icon: UiIconName; title: string }> = {
  shelf: { icon: 'site-shelf', title: '货架' },
  rack: { icon: 'site-rack', title: '机柜' },
  block: { icon: 'site-block', title: '方块' },
};

/** 模板面积 / 占地文案（empty 显示为 0 m²） */
function templateFootprint(key: SiteTemplateKey, areaM2: number, widthM: number, depthM: number): string {
  if (key === 'empty') return '0 m²';
  return `${areaM2} m² · ${widthM} × ${depthM} m`;
}

/* ────────────────────────────── 子组件 ────────────────────────────── */

function PanelSection({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 border-t border-line-800 pt-3 first:border-t-0 first:pt-0">
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="text-[11px] font-semibold tracking-wide text-ink-300">{title}</h2>
          {hint && <span className="text-[10px] leading-snug text-ink-500">{hint}</span>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function signalPathLabel(path: SiteWirelessPath): string {
  return `${path.apName} 到 ${path.clientName}`;
}

function SignalPathCard({ path }: { path: SiteWirelessPath }) {
  const quality = QUALITY_META[path.quality];
  return (
    <li
      data-site-signal={path.cableId}
      aria-label={signalPathLabel(path)}
      className="flex flex-col gap-1.5 rounded-md border border-line-800 bg-surface-900/70 px-2.5 py-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-ink-200">
          <span className="truncate">{path.apName}</span>
          <span className="shrink-0 text-ink-600" aria-hidden="true">
            →
          </span>
          <span className="truncate">{path.clientName}</span>
        </div>
        <span
          className={`shrink-0 rounded border px-1.5 py-px text-[10px] font-medium ${quality.className}`}
        >
          {quality.label}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-ink-500">
        <span className="rounded bg-surface-800 px-1.5 py-px font-mono text-ink-300">{path.band}</span>
        <span>距离 {path.distanceM.toFixed(1)} m</span>
        <span>
          RSSI 估算 <span className="font-mono text-ink-300">{Math.round(path.estimatedRssiDbm)} dBm</span>
        </span>
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-ink-500">
        <span>自由空间 {path.freeSpaceLossDb.toFixed(1)} dB</span>
        <span>
          穿墙 / 障碍 {path.obstructionLossDb > 0 ? '−' : ''}
          {path.obstructionLossDb.toFixed(1)} dB
        </span>
      </div>

      {path.penetrations.length === 0 ? (
        <p className="text-[10px] leading-snug text-ink-600">
          直线路径未命中墙体或障碍盒体，无穿墙衰减。
        </p>
      ) : (
        <ul className="flex flex-col gap-1 border-t border-line-800 pt-1.5">
          {path.penetrations.map((hit, index) => (
            <li
              key={`${hit.kind}:${hit.id}:${index}`}
              data-site-penetration={hit.kind}
              className="flex items-start gap-1.5 text-[10px] leading-snug text-ink-400"
            >
              <Icon
                node={uiIcon(hit.kind === 'wall' ? 'site-wall' : 'site-block')}
                size={11}
                className="mt-px shrink-0 text-ink-500"
              />
              <span className="min-w-0 flex-1">
                <span className="text-ink-300">{hit.label}</span>
                <span className="text-ink-500"> · {SITE_MATERIALS[hit.material].label} · </span>
                <span className="font-mono text-warning-300">−{hit.attenuationDb} dB</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/* ────────────────────────────── 主组件 ────────────────────────────── */

export function SiteWorkspace({ onClose }: { onClose: () => void }) {
  const scenario = useApp((s) => s.scenario);
  const world = useApp((s) => s.world);
  const history = useApp((s) => s.history);
  const undo = useApp((s) => s.undo);
  const redo = useApp((s) => s.redo);
  const addSiteWall = useApp((s) => s.addSiteWall);
  const addSiteObstacle = useApp((s) => s.addSiteObstacle);
  const removeSiteElement = useApp((s) => s.removeSiteElement);
  const updateSiteWall = useApp((s) => s.updateSiteWall);
  const updateSiteObstacle = useApp((s) => s.updateSiteObstacle);
  const applySiteTemplate = useApp((s) => s.applySiteTemplate);
  const moveSiteDevice = useApp((s) => s.moveSiteDevice);
  const addSiteDevice = useApp((s) => s.addSiteDevice);
  const deleteSiteDevice = useApp((s) => s.deleteSiteDevice);

  const [view, setView] = useState<SiteViewMode>('plan');
  const [tool, setTool] = useState<SiteTool>('select');
  const [selected, setSelected] = useState<SiteSelection | null>(null);
  const [showSignals, setShowSignals] = useState(true);
  const [deviceTemplate, setDeviceTemplate] = useState('ap');
  const backRef = useRef<HTMLButtonElement>(null);

  /* 未编辑过的场景没有 site：展示与渲染统一用 emptySite()，首次编辑才写入 store */
  const site = useMemo(() => scenario.site ?? emptySite(), [scenario.site]);

  /* 无线链路估算：只读引擎结果；site 每次编辑都会换引用，因此这里跟着重算（很便宜） */
  const wireless = useMemo(() => measureSiteWireless(world, scenario.site), [world, scenario.site]);

  const activeTemplateKey = useMemo<SiteTemplateKey | null>(() => {
    // 模板只描述墙体 / 障碍物；devicePlacements 属于设备落位，不参与模板匹配。
    const target = JSON.stringify({
      version: site.version,
      walls: site.walls,
      obstacles: site.obstacles,
    });
    return SITE_TEMPLATES.find((template) => JSON.stringify(template.build()) === target)?.key ?? null;
  }, [site]);

  const deviceGroups = useMemo(() => {
    const counts = new Map<DeviceKind, number>();
    for (const device of scenario.devices) counts.set(device.kind, (counts.get(device.kind) ?? 0) + 1);
    return [...counts.entries()];
  }, [scenario.devices]);

  const cableGroups = useMemo(() => {
    const counts = new Map<CableType, number>();
    for (const cable of scenario.cables) counts.set(cable.type, (counts.get(cable.type) ?? 0) + 1);
    return [...counts.entries()];
  }, [scenario.cables]);

  const selectedWall =
    selected?.kind === 'wall' ? (site.walls.find((wall) => wall.id === selected.id) ?? null) : null;
  const selectedObstacle =
    selected?.kind === 'obstacle'
      ? (site.obstacles.find((item) => item.id === selected.id) ?? null)
      : null;
  const selectedDevice =
    selected?.kind === 'device'
      ? (scenario.devices.find((device) => device.id === selected.id) ?? null)
      : null;
  const selectedKind: SiteSelection['kind'] | null = selectedWall
    ? 'wall'
    : selectedObstacle
      ? 'obstacle'
      : selectedDevice
        ? 'device'
        : null;

  /* 打开即聚焦「返回工作区」，与设置页一致的键盘入口 */
  useEffect(() => {
    backRef.current?.focus();
  }, []);

  /* 撤销/重做、应用模板或删除后选中元素可能已不存在：自动清掉，避免检查器显示幽灵数据 */
  useEffect(() => {
    if (!selected) return;
    const exists =
      selected.kind === 'wall'
        ? (scenario.site?.walls.some((wall) => wall.id === selected.id) ?? false)
        : selected.kind === 'obstacle'
          ? (scenario.site?.obstacles.some((item) => item.id === selected.id) ?? false)
          : scenario.devices.some((device) => device.id === selected.id);
    if (!exists) setSelected(null);
  }, [scenario.devices, scenario.site, selected]);

  /* 键盘：Delete/Backspace 删除选中；Esc 关闭工作区（输入控件内不抢键；画布草稿的 Esc 由 SiteScene 先消费） */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editable = target?.closest('input, textarea, select, [contenteditable="true"]') ?? null;
      if (!editable && (event.ctrlKey || event.metaKey) && !event.altKey) {
        const key = event.key.toLowerCase();
        if (key === 'z') {
          event.preventDefault();
          if (event.shiftKey) redo();
          else undo();
          return;
        }
        if (key === 'y') {
          event.preventDefault();
          redo();
          return;
        }
      }
      if (event.key === 'Escape') {
        if (editable) return;
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (editable || !selected) return;
      event.preventDefault();
      if (selected.kind === 'device') deleteSiteDevice(selected.id);
      else removeSiteElement(selected.kind, selected.id);
      setSelected(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteSiteDevice, onClose, redo, removeSiteElement, selected, undo]);

  const chooseTool = (next: SiteTool) => {
    setTool(next);
    // 3D 视图不绘制：选到绘制工具时自动回到平面，避免"选了货架却拖不动"的困惑
    if (next !== 'select' && view === '3d') setView('plan');
  };

  const handleAddWall: ComponentProps<typeof SiteScene>['onAddWall'] = (a, b) => {
    const id = addSiteWall(a, b);
    if (id) setSelected({ kind: 'wall', id });
  };

  const handleAddObstacle: ComponentProps<typeof SiteScene>['onAddObstacle'] = (draft) => {
    const id = addSiteObstacle(draft);
    if (id) setSelected({ kind: 'obstacle', id });
  };

  const handleAddDevice: ComponentProps<typeof SiteScene>['onAddDevice'] = (point) => {
    const id = addSiteDevice(deviceTemplate, point);
    if (id) setSelected({ kind: 'device', id });
  };

  const handleMoveDevice: ComponentProps<typeof SiteScene>['onMoveDevice'] = (deviceId, point) => {
    moveSiteDevice(deviceId, point);
  };

  const applyTemplate = (key: SiteTemplateKey) => {
    const template = SITE_TEMPLATES.find((item) => item.key === key);
    if (!template) return;
    applySiteTemplate(template.build(), template.name);
    setSelected(null);
  };

  const deleteSelected = () => {
    if (!selected) return;
    if (selected.kind === 'device') deleteSiteDevice(selected.id);
    else removeSiteElement(selected.kind, selected.id);
    setSelected(null);
  };

  const activeTool = SITE_TOOLS.find((item) => item.id === tool) ?? SITE_TOOLS[0]!;
  const toolHint =
    view === '3d'
      ? '3D 视图 · 拖拽旋转视角，点击选中墙体/障碍物/设备；画墙、放置障碍物与设备请切回平面视图'
      : tool === 'select'
        ? '平面视图 · 点击选中墙体/障碍物/设备；拖动设备只改 3D 落位（2D 布局不变）；Delete 删除'
        : tool === 'device'
          ? `平面视图 · 点击放置${DEVICE_TEMPLATES.find((item) => item.key === deviceTemplate)?.label ?? '设备'}（逻辑拓扑与 2D 同步，3D 落位独立）`
          : tool === 'wall'
            ? '平面视图 · 在画布按住拖拽画墙（0.5 m 网格吸附）'
            : `平面视图 · 在画布拖出矩形放置${activeTool.label}`;

  return (
    <div
      data-site-workspace
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface-950 text-ink-100"
    >
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-800 bg-surface-900 px-3 py-2.5 sm:px-4">
        <button
          ref={backRef}
          type="button"
          data-site-back
          onClick={onClose}
          title="返回工作区（Esc）"
          className="group flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-line-700 bg-surface-800/60 px-2.5 text-xs font-medium text-ink-200 transition hover:border-primary-500 hover:text-primary-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          <Icon
            node={uiIcon('chevron-left')}
            size={14}
            className="text-ink-500 transition group-hover:text-primary-300"
          />
          <span className="hidden sm:inline">返回工作区</span>
          <span className="sm:hidden">返回</span>
        </button>

        <span className="hidden h-6 w-px shrink-0 bg-surface-800 sm:block" aria-hidden="true" />

        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-700 bg-surface-950/50 text-primary-400"
          >
            <Icon node={uiIcon('site')} size={16} />
          </span>
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate text-sm leading-tight font-semibold text-ink-100">3D 空间</h1>
            <span className="hidden truncate text-[10px] leading-tight text-ink-500 lg:block">
              空间积木 · 穿墙衰减估算（规划级）
            </span>
          </div>
        </div>

        <div
          role="group"
          aria-label="视图切换"
          className="flex items-center gap-0.5 rounded-md border border-line-700 bg-surface-950/60 p-0.5"
        >
          {VIEW_MODES.map((mode) => {
            const active = view === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                data-site-view={mode.id}
                aria-pressed={active}
                title={mode.title}
                onClick={() => setView(mode.id)}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-primary-500/20 text-primary-100'
                    : 'text-ink-400 hover:bg-surface-800 hover:text-ink-100'
                }`}
              >
                <Icon node={uiIcon(mode.icon)} size={12} />
                {mode.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-site-signals
          aria-pressed={showSignals}
          onClick={() => setShowSignals((value) => !value)}
          title="信号链路：显示 / 隐藏 AP→终端的无线波束（信号面板始终估算）"
          className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition ${
            showSignals
              ? 'border-success-500/50 bg-success-500/10 text-success-200'
              : 'border-line-700 bg-surface-800/60 text-ink-400 hover:text-ink-100'
          }`}
        >
          <Icon node={uiIcon('site-signals')} size={13} />
          信号链路
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={!history.canUndo}
            onClick={undo}
            title={history.canUndo ? `撤销：${history.undoLabel ?? ''}（Ctrl+Z）` : '没有可撤销的操作'}
            aria-label="撤销"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-line-700 bg-surface-800 text-ink-200 transition hover:bg-surface-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon node={uiIcon('undo')} size={14} />
          </button>
          <button
            type="button"
            disabled={!history.canRedo}
            onClick={redo}
            title={history.canRedo ? `重做：${history.redoLabel ?? ''}（Ctrl+Shift+Z / Ctrl+Y）` : '没有可重做的操作'}
            aria-label="重做"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-line-700 bg-surface-800 text-ink-200 transition hover:bg-surface-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon node={uiIcon('redo')} size={14} />
          </button>
          <span className="hidden items-center gap-1.5 text-[10px] text-ink-500 md:flex">
            <kbd className="inline-flex h-5 min-w-[1.6rem] items-center justify-center rounded border border-line-600 border-b-2 border-b-line-500 bg-surface-800 px-1.5 font-mono text-[10px] font-semibold text-ink-300">
              Esc
            </kbd>
            返回工作区
          </span>
          <button
            type="button"
            data-site-close
            onClick={onClose}
            title="关闭 3D 空间（Esc）"
            aria-label="关闭 3D 空间"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-line-700 text-ink-400 transition hover:border-line-500 hover:bg-surface-800 hover:text-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          >
            <Icon node={uiIcon('close')} size={14} />
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="空间工具"
          className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-line-800 bg-surface-900/70 px-1.5 py-2 lg:w-16"
        >
          <span className="hidden pb-0.5 text-[9px] font-semibold tracking-wider text-ink-600 uppercase lg:block">
            工具
          </span>
          {SITE_TOOLS.map((item) => {
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-site-tool={item.id}
                aria-pressed={active}
                title={item.title}
                onClick={() => chooseTool(item.id)}
                className={`flex w-full flex-col items-center gap-0.5 rounded-md border px-1 py-1.5 text-[10px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                  active
                    ? 'border-primary-500/60 bg-primary-500/15 text-primary-100'
                    : 'border-transparent text-ink-400 hover:border-line-800 hover:bg-surface-800/60 hover:text-ink-100'
                }`}
              >
                <Icon node={uiIcon(item.icon)} size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
          <div className="mt-auto hidden flex-col items-center gap-1 pt-2 text-center text-[9px] leading-tight text-ink-600 lg:flex">
            <Icon node={uiIcon('site')} size={13} />
            <span>1 格 = 0.5 m</span>
          </div>
        </aside>

        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1" data-site-scene-host>
            <SiteScene
              site={site}
              world={world}
              cables={scenario.cables}
              paths={wireless}
              view={view}
              tool={tool}
              selected={selected}
              showSignals={showSignals}
              onAddWall={handleAddWall}
              onAddObstacle={handleAddObstacle}
              onAddDevice={handleAddDevice}
              onMoveDevice={handleMoveDevice}
              onSelect={setSelected}
            />
          </div>
          <footer className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-800 bg-surface-900/80 px-3 py-1.5 text-[10px] text-ink-400">
            <span>{toolHint}</span>
            <span className="ml-auto flex items-center gap-2.5 font-mono text-ink-500">
              <span data-site-count="walls">墙体 {site.walls.length}</span>
              <span data-site-count="obstacles">障碍物 {site.obstacles.length}</span>
              <span data-site-count="devices">设备 {scenario.devices.length}</span>
              <span data-site-count="links">无线链路 {wireless.length}</span>
            </span>
          </footer>
        </main>

        <aside
          aria-label="空间检查器与信号"
          className="flex w-64 shrink-0 flex-col overflow-y-auto border-l border-line-800 bg-surface-900/60 lg:w-72 xl:w-80"
        >
          <div className="flex flex-col gap-3.5 p-3">
            <PanelSection
              title="空间模板"
              hint="替换整个空间层；应用后可用撤销恢复"
              action={
                <Icon node={uiIcon('site-template')} size={13} className="shrink-0 text-ink-500" />
              }
            >
              <ul className="flex flex-col gap-1.5">
                {SITE_TEMPLATES.map((template) => {
                  const active = activeTemplateKey === template.key;
                  return (
                    <li key={template.key}>
                      <button
                        type="button"
                        data-site-template={template.key}
                        aria-pressed={active}
                        title={`${template.description}（${templateFootprint(template.key, template.areaM2, template.widthM, template.depthM)}）`}
                        onClick={() => applyTemplate(template.key)}
                        className={`flex w-full flex-col gap-0.5 rounded-md border px-2.5 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                          active
                            ? 'border-primary-500/60 bg-primary-500/10 text-primary-100'
                            : 'border-line-700 bg-surface-900/60 text-ink-300 hover:border-line-500 hover:bg-surface-800'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
                            {template.name}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-ink-500">
                            {templateFootprint(template.key, template.areaM2, template.widthM, template.depthM)}
                          </span>
                        </span>
                        <span className="text-[10px] leading-snug text-ink-500">
                          {template.description}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </PanelSection>

            <PanelSection
              title="添加设备"
              hint="逻辑拓扑与 2D 同步；3D 落位独立"
              action={<Icon node={uiIcon('site-device')} size={13} className="shrink-0 text-ink-500" />}
            >
              <Field label="设备模板" hint="选「设备」工具后在平面视图点击落位；新设备同时出现在 2D 与 3D">
                <Select<string>
                  value={deviceTemplate}
                  options={DEVICE_TEMPLATES.map((template) => ({
                    value: template.key,
                    label: template.label,
                  }))}
                  onChange={(key) => setDeviceTemplate(key)}
                />
              </Field>
            </PanelSection>

            <PanelSection
              title="选中元素"
              action={
                selectedKind ? (
                  <span className="shrink-0 font-mono text-[10px] text-ink-500">
                    {selectedWall?.id ?? selectedObstacle?.id ?? selectedDevice?.id}
                  </span>
                ) : undefined
              }
            >
              {!selectedWall && !selectedObstacle && !selectedDevice && (
                <p
                  data-site-inspector-empty
                  className="rounded-md border border-dashed border-line-700 bg-surface-900/40 px-2.5 py-2 text-[10px] leading-relaxed text-ink-500"
                >
                  还没有选中元素。用「选择」工具点击墙体、障碍物或设备；在平面视图用左侧「设备 / 墙体 /
                  货架 / 机柜 / 方块」工具添加。
                </p>
              )}

              {selectedWall && (
                <div data-site-inspector="wall" className="flex flex-col gap-2.5">
                  <div className="flex flex-col gap-1.5 rounded-md border border-line-800 bg-surface-900/60 px-2.5 py-2">
                    <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line-700 bg-surface-950/50 text-primary-300"
                    >
                      <Icon node={uiIcon('site-wall')} size={14} />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="text-[11px] font-semibold text-ink-200">墙体</span>
                      <span className="font-mono text-[10px] text-ink-500">
                        长{' '}
                        {Math.hypot(
                          selectedWall.b.x - selectedWall.a.x,
                          selectedWall.b.z - selectedWall.a.z,
                        ).toFixed(2)}{' '}
                        m
                      </span>
                    </div>
                    </div>
                    <span className="font-mono text-[10px] leading-snug text-ink-500">
                      a({selectedWall.a.x.toFixed(1)}, {selectedWall.a.z.toFixed(1)}) → b(
                      {selectedWall.b.x.toFixed(1)}, {selectedWall.b.z.toFixed(1)})
                    </span>
                  </div>

                  <Field
                    label="材质"
                    hint={`5G 参考衰减：每穿过一面墙 −${SITE_MATERIALS[selectedWall.material].attenuationDb['5G']} dB`}
                  >
                    <Select<SiteMaterialId>
                      value={selectedWall.material}
                      options={SITE_MATERIAL_IDS.map((id) => ({
                        value: id,
                        label: SITE_MATERIALS[id].label,
                      }))}
                      onChange={(material) => updateSiteWall(selectedWall.id, { material })}
                    />
                  </Field>

                  <div className="grid grid-cols-2 gap-2">
                    <Field label="高度（m）">
                      <NumberInput
                        value={selectedWall.heightM}
                        min={0.1}
                        max={20}
                        step={0.1}
                        onChange={(heightM) => updateSiteWall(selectedWall.id, { heightM })}
                      />
                    </Field>
                    <Field label="厚度（m）">
                      <NumberInput
                        value={selectedWall.thicknessM}
                        min={0.02}
                        max={2}
                        step={0.05}
                        onChange={(thicknessM) => updateSiteWall(selectedWall.id, { thicknessM })}
                      />
                    </Field>
                  </div>

                  <button
                    type="button"
                    data-site-delete
                    onClick={deleteSelected}
                    title="删除选中的墙体（Delete）"
                    className="flex items-center justify-center gap-1.5 rounded-md border border-danger-500/50 bg-danger-500/10 px-2.5 py-1.5 text-[11px] font-medium text-danger-200 transition hover:bg-danger-500/20"
                  >
                    <Icon node={uiIcon('delete')} size={13} />
                    删除墙体
                  </button>
                </div>
              )}

              {selectedDevice && (
                <div data-site-inspector="device" className="flex flex-col gap-2.5">
                  <div className="flex items-start gap-2 rounded-md border border-line-800 bg-surface-900/60 px-2.5 py-2">
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line-700 bg-surface-950/50 text-primary-300"
                    >
                      <Icon node={deviceIcon(selectedDevice.kind)} size={14} />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-[11px] font-semibold text-ink-200">
                        {selectedDevice.name}
                      </span>
                      <span className="font-mono text-[10px] text-ink-500">
                        {DEVICE_KIND_LABEL[selectedDevice.kind]} · {selectedDevice.id}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-md border border-line-800 bg-surface-900/40 px-2.5 py-2 text-[10px] leading-relaxed text-ink-500">
                    <span>
                      2D 布局「x/y」<br />
                      <span className="font-mono text-ink-300">
                        {selectedDevice.x}, {selectedDevice.y}
                      </span>
                    </span>
                    <span>
                      3D 落位（米）<br />
                      <span className="font-mono text-ink-300">
                        {(deviceSitePosition(selectedDevice, site)?.x ?? 0).toFixed(2)},{' '}
                        {(deviceSitePosition(selectedDevice, site)?.z ?? 0).toFixed(2)}
                      </span>
                    </span>
                  </div>

                  <p className="rounded-md border border-dashed border-line-700 bg-surface-900/40 px-2.5 py-2 text-[10px] leading-relaxed text-ink-500">
                    2D 布局是示意图，3D 落位是空间层坐标；两者独立。用「选择」工具在平面视图拖动设备只改 3D
                    落位，2D 布局保持不变。删除设备会同时从 2D 与 3D 移除（连带线缆）。
                  </p>

                  <button
                    type="button"
                    data-site-delete
                    onClick={deleteSelected}
                    title="删除选中的设备（Delete）"
                    className="flex items-center justify-center gap-1.5 rounded-md border border-danger-500/50 bg-danger-500/10 px-2.5 py-1.5 text-[11px] font-medium text-danger-200 transition hover:bg-danger-500/20"
                  >
                    <Icon node={uiIcon('delete')} size={13} />
                    删除设备（同步 2D）
                  </button>
                </div>
              )}

              {selectedObstacle && (
                <div data-site-inspector="obstacle" className="flex flex-col gap-2.5">
                  <div className="flex items-center gap-2 rounded-md border border-line-800 bg-surface-900/60 px-2.5 py-2">
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line-700 bg-surface-950/50 text-primary-300"
                    >
                      <Icon node={uiIcon(OBSTACLE_TOOL_META[selectedObstacle.kind].icon)} size={14} />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-[11px] font-semibold text-ink-200">
                        {selectedObstacle.name ?? SITE_OBSTACLE_KIND_LABEL[selectedObstacle.kind]}
                      </span>
                      <span className="font-mono text-[10px] text-ink-500">
                        {SITE_OBSTACLE_KIND_LABEL[selectedObstacle.kind]} · 中心（
                        {selectedObstacle.x.toFixed(1)}, {selectedObstacle.z.toFixed(1)}）m
                      </span>
                    </div>
                  </div>

                  <Field
                    label="材质"
                    hint={`5G 参考衰减：每穿过一个盒体 −${SITE_MATERIALS[selectedObstacle.material].attenuationDb['5G']} dB`}
                  >
                    <Select<SiteMaterialId>
                      value={selectedObstacle.material}
                      options={SITE_MATERIAL_IDS.map((id) => ({
                        value: id,
                        label: SITE_MATERIALS[id].label,
                      }))}
                      onChange={(material) => updateSiteObstacle(selectedObstacle.id, { material })}
                    />
                  </Field>

                  <div className="grid grid-cols-2 gap-2">
                    <Field label="宽（m）">
                      <NumberInput
                        value={selectedObstacle.widthM}
                        min={0.05}
                        max={100}
                        step={0.1}
                        onChange={(widthM) => updateSiteObstacle(selectedObstacle.id, { widthM })}
                      />
                    </Field>
                    <Field label="深（m）">
                      <NumberInput
                        value={selectedObstacle.depthM}
                        min={0.05}
                        max={100}
                        step={0.1}
                        onChange={(depthM) => updateSiteObstacle(selectedObstacle.id, { depthM })}
                      />
                    </Field>
                    <Field label="高（m）">
                      <NumberInput
                        value={selectedObstacle.heightM}
                        min={0.05}
                        max={20}
                        step={0.1}
                        onChange={(heightM) => updateSiteObstacle(selectedObstacle.id, { heightM })}
                      />
                    </Field>
                  </div>

                  <button
                    type="button"
                    data-site-delete
                    onClick={deleteSelected}
                    title="删除选中的障碍物（Delete）"
                    className="flex items-center justify-center gap-1.5 rounded-md border border-danger-500/50 bg-danger-500/10 px-2.5 py-1.5 text-[11px] font-medium text-danger-200 transition hover:bg-danger-500/20"
                  >
                    <Icon node={uiIcon('delete')} size={13} />
                    删除障碍物
                  </button>
                </div>
              )}
            </PanelSection>

            <PanelSection
              title="信号链路"
              hint="AP → 终端 · 按材质估算穿墙 / 障碍衰减"
              action={
                <span className="shrink-0 rounded border border-line-700 bg-surface-950/50 px-1.5 py-px font-mono text-[10px] text-ink-400">
                  {wireless.length} 条
                </span>
              }
            >
              {wireless.length === 0 ? (
                <p
                  data-site-signals-empty
                  className="rounded-md border border-dashed border-line-700 bg-surface-900/40 px-2.5 py-2 text-[10px] leading-relaxed text-ink-500"
                >
                  当前拓扑里没有可估算的无线链路。回到 2D 工作区用「连线」把 AP 与无线终端连起来，
                  再回来查看穿墙衰减与 RSSI 估算。
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {wireless.map((path) => (
                    <SignalPathCard key={path.cableId} path={path} />
                  ))}
                </ul>
              )}

              <div
                data-site-notes
                className="rounded-md border border-line-800 bg-surface-950/50 px-2.5 py-2"
              >
                <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold text-ink-400">
                  <Icon node={uiIcon('info')} size={11} />
                  模型口径与已知简化
                </div>
                <ul className="flex list-disc flex-col gap-1 pl-3.5 text-[10px] leading-relaxed text-ink-500 marker:text-ink-600">
                  {SITE_WIRELESS_NOTES.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            </PanelSection>

            <PanelSection title="设备与线缆图例" hint="按当前场景统计；3D 场景按设备类型显示图标与名称">
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-semibold text-ink-500">设备（{scenario.devices.length}）</span>
                {deviceGroups.length === 0 ? (
                  <span className="text-[10px] text-ink-600">场景里还没有设备。</span>
                ) : (
                  <ul className="grid grid-cols-2 gap-x-2 gap-y-1">
                    {deviceGroups.map(([kind, count]) => (
                      <li key={kind} className="flex items-center gap-1.5 text-[10px] text-ink-400">
                        <Icon
                          node={deviceIcon(kind)}
                          size={12}
                          className="shrink-0 text-ink-500"
                        />
                        <span className="min-w-0 flex-1 truncate">{DEVICE_KIND_LABEL[kind]}</span>
                        <span className="shrink-0 font-mono text-ink-500">×{count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex flex-col gap-1.5 border-t border-line-800 pt-2">
                <span className="text-[10px] font-semibold text-ink-500">线缆（{scenario.cables.length}）</span>
                {cableGroups.length === 0 ? (
                  <span className="text-[10px] text-ink-600">场景里还没有线缆。</span>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {cableGroups.map(([type, count]) => (
                      <li key={type} className="flex items-center gap-1.5 text-[10px] text-ink-400">
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-3 shrink-0 rounded-full bg-ink-600"
                        />
                        <span className="min-w-0 flex-1 truncate">{cableLabel(type)}</span>
                        <span className="shrink-0 font-mono text-ink-500">×{count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </PanelSection>
          </div>
        </aside>
      </div>
    </div>
  );
}
