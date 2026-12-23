/**
 * C1Workbench — C1 工位交互控件层（非装饰）。
 *
 * 与 C1Ornament 的纯装饰层分开：本层挂在 SkinOrnaments 的 aria-hidden 装饰宿主之外，
 * 只对 C1 渲染，承载真正可操作 / 可聚焦的控件：
 *   · 左上角：LOD 仪器条（真实 viewport.k）+ 左侧竖向工具轨（选择 / 连线 / 适应视图 / 网格吸附）；
 *   · 右下角（帮助按钮上方）：缩略图导航（设备骨架 + 当前视野矩形，点击 / 拖拽居中）。
 * 控件层本身 pointer-events-none，只有工具轨与缩略图接收指针事件；不改画布几何 / 命中。
 * 避让：工具轨在左缘标尺旁（left 26px），连线模式提示出现时整组下移；缩略图在帮助按钮上方；
 * 画布宽度 < 448px 时整组控件隐藏（1280 窗口默认画布 468px，仍显示）：
 * 缩略图左缘 = 画布宽 - 160，必须让开左下角 247px 宽的 C1 HUD（右缘 = 26 + 247）。
 * 性能：设备骨架按 world 记忆化；810 台设备的 IDC 只做一次 O(n) 投影，
 * 视野变化时只用 canvas fillRect 重绘缓存好的小矩形与一个视野框。
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Cable, Magnet, Maximize2, MousePointer2 } from 'lucide';
import type { World } from '@toposmith/anvil';
import { C1LodChip } from './C1Ornament';
import { worldContentBounds } from '../../lib/fit';
import { hitRect } from '../../lib/geometry';
import { Icon, type IconNode } from '../../lib/icons';
import { useApp } from '../../state/store';

/** 缩略图内部画布尺寸（CSS px）；外层宽 148px = 146 + 2px 边框。 */
const MINI_W = 146;
const MINI_H = 88;
/** 画布窄于此宽度时整组控件隐藏，避免缩略图 / LOD 条压住左下角 C1 HUD（26 + 247 = 273）。 */
const MIN_CONTROLS_CANVAS_W = 448;

interface MiniRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface MiniSkeleton {
  /** 世界单位 → 缩略图像素的统一缩放（保持比例） */
  scale: number;
  offsetX: number;
  offsetY: number;
  /** 内容边界（设备 ∪ 连线），点击时把世界坐标夹在边界内 */
  bounds: { x: number; y: number; w: number; h: number };
  racks: MiniRect[];
  devices: MiniRect[];
}

/**
 * 骨架缓存：按 world 对象引用复用。切换皮肤 / 平移缩放都不会新建 world，
 * 因此 C1 → 其他皮肤 → C1 往返时不必重新计算内容边界与 810 个设备矩形。
 * WeakMap 让旧世界的缓存随 GC 回收。
 */
const skeletonCache = new WeakMap<World, MiniSkeleton | null>();

/** 把当前世界的设备骨架投影到缩略图像素坐标；只依赖 world，视野变化不重算。 */
function buildSkeleton(world: World): MiniSkeleton | null {
  const cached = skeletonCache.get(world);
  if (cached !== undefined) return cached;
  const bounds = worldContentBounds(world);
  if (!bounds || bounds.w <= 0 || bounds.h <= 0) {
    skeletonCache.set(world, null);
    return null;
  }
  const pad = Math.max(24, Math.max(bounds.w, bounds.h) * 0.05);
  const minX = bounds.x - pad;
  const minY = bounds.y - pad;
  const spanW = Math.max(bounds.w + pad * 2, 1);
  const spanH = Math.max(bounds.h + pad * 2, 1);
  const scale = Math.min(MINI_W / spanW, MINI_H / spanH);
  const offsetX = (MINI_W - spanW * scale) / 2 - minX * scale;
  const offsetY = (MINI_H - spanH * scale) / 2 - minY * scale;
  const racks: MiniRect[] = [];
  const devices: MiniRect[] = [];
  for (const device of world.ordered) {
    const rect = hitRect(device);
    const target = device.kind === 'rack' ? racks : devices;
    target.push({
      x: rect.x * scale + offsetX,
      y: rect.y * scale + offsetY,
      // 极小的设备在缩略图里保底 1px，否则 810 台场景会整片消失
      w: Math.max(1, rect.w * scale),
      h: Math.max(1, rect.h * scale),
    });
  }
  const skeleton = { scale, offsetX, offsetY, bounds, racks, devices };
  skeletonCache.set(world, skeleton);
  return skeleton;
}

function RailButton({
  tool,
  label,
  hint,
  icon,
  pressed,
  onClick,
}: {
  tool: 'select' | 'link' | 'fit' | 'snap';
  label: string;
  hint: string;
  icon: IconNode;
  /** 切换型工具有 pressed；动作型（适应视图）不传 */
  pressed?: boolean;
  onClick: () => void;
}): ReactNode {
  const stateClass =
    pressed === true
      ? 'border-primary-500 bg-primary-500/15 text-primary-300'
      : 'border-transparent text-ink-400 hover:border-line-700 hover:bg-surface-800 hover:text-ink-200';
  return (
    <button
      type="button"
      data-c1-tool={tool}
      aria-label={label}
      aria-pressed={pressed}
      title={hint}
      onClick={onClick}
      /* 按钮上的 Space / Enter 不要冒泡到画布的全局快捷键（空格平移 / 删除等） */
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
      }}
      className={`flex h-6 w-6 items-center justify-center rounded-[3px] border transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-500 ${stateClass}`}
    >
      <Icon node={icon} size={13} />
    </button>
  );
}

function C1Minimap(): ReactNode {
  const world = useApp((s) => s.world);
  const viewport = useApp((s) => s.viewport);
  const canvasSize = useApp((s) => s.canvasSize);
  const appearance = useApp((s) => s.settings.appearance);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const skeleton = useMemo(() => buildSkeleton(world), [world]);

  /* 骨架 + 视野框：只在 world / viewport / 画布尺寸 / 外观变化时重绘 */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const pixelW = Math.round(MINI_W * dpr);
    const pixelH = Math.round(MINI_H * dpr);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, MINI_W, MINI_H);
    if (!skeleton) return;

    const rootStyle = getComputedStyle(document.documentElement);
    const token = (name: string, fallback: string) =>
      rootStyle.getPropertyValue(name).trim() || fallback;
    const ink = token('--skin-slate-400', '#4F5761');
    const rackInk = token('--skin-slate-500', '#5E6670');

    // 机柜是容器，先画；普通设备后画。全部是像素级 fillRect，810 台也只是一次线性遍历。
    ctx.fillStyle = rackInk;
    ctx.globalAlpha = 0.26;
    for (const rect of skeleton.racks) ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.62;
    for (const rect of skeleton.devices) ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = rackInk;
    ctx.lineWidth = 0.75;
    for (const rect of skeleton.racks) {
      ctx.strokeRect(rect.x + 0.375, rect.y + 0.375, Math.max(0.5, rect.w - 0.75), Math.max(0.5, rect.h - 0.75));
    }
    ctx.globalAlpha = 1;

    // 当前视野：屏幕矩形反算回世界，再投到缩略图；完全移出内容时按面板边缘裁切而不画反矩形。
    const k = viewport.k || 1;
    const toMiniX = (worldX: number) => worldX * skeleton.scale + skeleton.offsetX;
    const toMiniY = (worldY: number) => worldY * skeleton.scale + skeleton.offsetY;
    const vx1 = toMiniX(-viewport.x / k);
    const vy1 = toMiniY(-viewport.y / k);
    const vx2 = toMiniX((canvasSize.width - viewport.x) / k);
    const vy2 = toMiniY((canvasSize.height - viewport.y) / k);
    const x1 = Math.max(0, Math.min(MINI_W, vx1));
    const y1 = Math.max(0, Math.min(MINI_H, vy1));
    const x2 = Math.max(0, Math.min(MINI_W, vx2));
    const y2 = Math.max(0, Math.min(MINI_H, vy2));
    if (x2 - x1 > 0.5 && y2 - y1 > 0.5) {
      ctx.fillStyle = token('--skin-canvas-marquee-fill', 'rgba(43, 76, 255, 0.12)');
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
      ctx.strokeStyle = token('--skin-canvas-selection', '#2B4CFF');
      ctx.lineWidth = 1.25;
      ctx.strokeRect(
        x1 + 0.625,
        y1 + 0.625,
        Math.max(0.5, x2 - x1 - 1.25),
        Math.max(0.5, y2 - y1 - 1.25),
      );
    }
  }, [skeleton, viewport, canvasSize, appearance]);

  /* 点击 / 拖拽：把缩略图像素换算成世界坐标，保持当前缩放、把该点移到画布中心。 */
  const recenterAt = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !skeleton) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const miniX = ((clientX - rect.left) / rect.width) * MINI_W;
      const miniY = ((clientY - rect.top) / rect.height) * MINI_H;
      const rawX = (miniX - skeleton.offsetX) / skeleton.scale;
      const rawY = (miniY - skeleton.offsetY) / skeleton.scale;
      const worldX = Math.min(skeleton.bounds.x + skeleton.bounds.w, Math.max(skeleton.bounds.x, rawX));
      const worldY = Math.min(skeleton.bounds.y + skeleton.bounds.h, Math.max(skeleton.bounds.y, rawY));
      const state = useApp.getState();
      if (state.canvasSize.width <= 0 || state.canvasSize.height <= 0) return;
      const k = state.viewport.k || 1;
      state.setViewport({
        k,
        x: state.canvasSize.width / 2 - worldX * k,
        y: state.canvasSize.height / 2 - worldY * k,
      });
    },
    [skeleton],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    recenterAt(event.clientX, event.clientY);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    recenterAt(event.clientX, event.clientY);
  };
  const endDrag = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    draggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      data-c1-minimap
      className="pointer-events-auto absolute right-3 bottom-[52px] hidden w-[148px] overflow-hidden rounded-[4px] border border-line-700 bg-surface-900/95 shadow-lg lg:block"
    >
      <div className="flex items-center justify-between border-b border-line-700/70 px-2 py-[5px] font-mono text-[9px] leading-none tracking-[0.08em] text-ink-500">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-1 w-1 rounded-full bg-primary-500" />
          导航
        </span>
        <span>视野</span>
      </div>
      <div className="relative bg-surface-950">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="拓扑缩略图：显示设备分布与当前视野，点击或拖动可移动视野"
          title="点击或拖动以移动视野"
          width={MINI_W}
          height={MINI_H}
          style={{ width: MINI_W, height: MINI_H }}
          className="block cursor-crosshair touch-none select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={() => {
            draggingRef.current = false;
          }}
        />
        {!skeleton && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[9px] text-ink-500">
            空
          </span>
        )}
      </div>
    </div>
  );
}

export function C1Workbench(): ReactNode {
  const linkMode = useApp((s) => s.linkMode);
  const snapEnabled = useApp((s) => s.snapEnabled);
  const canvasWidth = useApp((s) => s.canvasSize.width);
  const showControls = canvasWidth >= MIN_CONTROLS_CANVAS_W;

  if (!showControls) return null;

  return (
    <>
      {/* 工具轨 + LOD 条：贴画布最左缘（窄 28px，压在标尺上而不盖默认设备卡），避开右上角读数 / 图例与左下角 C1 HUD；连线模式提示出现时下移 */}
      <div
        data-c1-workbench-tools
        className={`pointer-events-none absolute left-0 hidden flex-col items-start gap-2 lg:flex ${
          linkMode ? 'top-[68px]' : 'top-[26px]'
        }`}
      >
        <C1LodChip />
        <div
          role="toolbar"
          aria-label="工位工具"
          aria-orientation="vertical"
          className="pointer-events-auto flex flex-col gap-0.5 rounded-[4px] border border-line-700 bg-surface-900/95 p-0.5 shadow-lg"
        >
          <RailButton
            tool="select"
            label="选择"
            hint="选择工具（退出连线模式）"
            icon={MousePointer2}
            pressed={!linkMode}
            onClick={() => useApp.getState().setLinkMode(false)}
          />
          <RailButton
            tool="link"
            label="连线"
            hint="连线工具：点击端口连接设备（Esc 退出）"
            icon={Cable}
            pressed={linkMode}
            onClick={() => useApp.getState().setLinkMode(true)}
          />
          <span aria-hidden="true" className="mx-1 my-0.5 h-px bg-line-700" />
          <RailButton
            tool="fit"
            label="适应视图"
            hint="适应视图：把全部内容缩放到视野内"
            icon={Maximize2}
            onClick={() => useApp.getState().fitView()}
          />
          <RailButton
            tool="snap"
            label="网格吸附"
            hint={snapEnabled ? '网格吸附：已开启（点击关闭，按住 Alt 临时关闭）' : '网格吸附：已关闭（点击开启）'}
            icon={Magnet}
            pressed={snapEnabled}
            onClick={() => useApp.getState().setSnapEnabled(!snapEnabled)}
          />
        </div>
      </div>
      <C1Minimap />
    </>
  );
}
