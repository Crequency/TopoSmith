/**
 * C1Ornament — C1 工位 · 签名装饰。
 *
 * 工位仪表：画布上缘 / 左缘的细发丝标尺 + 左下角坐标 HUD。
 * - 标尺刻度与数值由真实 viewport（平移 / 缩放）换算成世界坐标，随交互实时更新；
 * - HUD 显示画布视口中心的世界坐标 x / y、缩放、网格吸附与网格步长（GRID_SIZE）。
 * 纯装饰：全部 absolute、pointer-events-none，不参与布局 / 命中 / 几何，不渲染按钮。
 * 交互控件（工具轨 / 缩略图导航）在 C1Workbench 里，与装饰层分属两个兄弟层；
 * 本文件另外导出只读的 LOD 仪器条（C1LodChip），由 C1Workbench 渲染在非 aria-hidden 层。
 * 避让：上缘止于右上角读数 / 图例之前，左缘止于左下角流控之前；
 * 连线模式提示出现时收起标尺；< 1024px 隐藏标尺（HUD 保留）。
 */
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { GRID_SIZE } from '../../lib/geometry';
import type { Viewport } from '../../state/store';
import { useApp } from '../../state/store';

/** 标尺厚度（px）：比 C1 mockup 的 20px 略压薄，作为画布边缘的工位刻度框。 */
const RULER = 18;
/** 上缘标尺右端预留：让出右上角的「设备 / 链路 / 缩放」读数与速率图例。 */
const TOP_RESERVE = 232;
/** 左缘标尺底端预留：让出左下角的流向控制条（bottom-3 + 约 40px 高）。 */
const LEFT_RESERVE = 60;

/** 主刻度至少间隔 48px，从 1 / 2 / 5 × 10ⁿ 中取一个世界步长。 */
function majorStep(k: number): number {
  for (let mag = 1; mag <= 1_000_000; mag *= 10) {
    for (const factor of [1, 2, 5]) {
      const step = factor * mag;
      if (step * k >= 48) return step;
    }
  }
  return 1_000_000;
}

interface Tick {
  world: number;
  pos: number;
  major: boolean;
}

/** 按标尺长度生成刻度：主刻度每 major 一个，中间 4 个次刻度。 */
function ticksFor(viewport: Viewport, axis: 'x' | 'y', length: number): Tick[] {
  const k = viewport.k || 1;
  const offset = axis === 'x' ? viewport.x : viewport.y;
  const minor = majorStep(k) / 5;
  const ticks: Tick[] = [];
  for (let i = Math.floor(-offset / (minor * k)); ; i++) {
    const pos = i * minor * k + offset;
    if (pos > length) break;
    if (pos >= 0) ticks.push({ world: i * minor, pos, major: i % 5 === 0 });
  }
  return ticks;
}

/** 一组标尺刻度：主线贯通标尺，次线只在靠画布一侧留 6px 短刻，主刻度带真实世界坐标。 */
function RulerTicks({
  ticks,
  axis,
  length,
}: {
  ticks: Tick[];
  axis: 'x' | 'y';
  length: number;
}): ReactNode {
  return (
    <>
      {ticks.map((tick, index) => {
        if (!tick.major) {
          return axis === 'x' ? (
            <span
              key={index}
              className="absolute bottom-0 h-[6px] w-px bg-surface-500/25"
              style={{ left: tick.pos }}
            />
          ) : (
            <span
              key={index}
              className="absolute right-0 h-px w-[6px] bg-surface-500/25"
              style={{ top: tick.pos }}
            />
          );
        }
        const labelVisible =
          tick.pos >= RULER - 3 &&
          tick.pos <= (axis === 'x' ? length - 24 : length - 12);
        return (
          <Fragment key={index}>
            {axis === 'x' ? (
              <span
                className="absolute inset-y-0 w-px bg-surface-500/50"
                style={{ left: tick.pos }}
              />
            ) : (
              <span
                className="absolute inset-x-0 h-px bg-surface-500/50"
                style={{ top: tick.pos }}
              />
            )}
            {labelVisible ? (
              <span
                className="absolute font-mono text-[8px] leading-none tracking-[.02em] text-ink-500 tabular-nums"
                style={
                  axis === 'x'
                    ? { left: tick.pos + 3, top: 2 }
                    : { left: 4, top: tick.pos + 3 }
                }
              >
                {Math.round(tick.world)}
              </span>
            ) : null}
          </Fragment>
        );
      })}
    </>
  );
}

/** 工位准星：HUD 与标尺角块共用的天蓝十字丝（纯 CSS，无字形依赖）。 */
function Crosshair({ className }: { className: string }): ReactNode {
  return (
    <span className={`relative inline-block shrink-0 ${className}`}>
      <span className="absolute left-0 top-1/2 h-px w-full -translate-y-1/2 bg-primary-400" />
      <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-primary-400" />
    </span>
  );
}

export function C1Ornament(): ReactNode {
  const viewport = useApp((s) => s.viewport);
  const canvasSize = useApp((s) => s.canvasSize);
  const snapEnabled = useApp((s) => s.snapEnabled);
  const linkMode = useApp((s) => s.linkMode);

  const k = viewport.k || 1;
  const zoom = Math.round(k * 100);
  // 画布视口中心对应的世界坐标（screen = world × k + viewport，取逆）
  const centerX = Math.round((canvasSize.width / 2 - viewport.x) / k);
  const centerY = Math.round((canvasSize.height / 2 - viewport.y) / k);
  const topWidth = Math.max(0, canvasSize.width - TOP_RESERVE);
  const leftHeight = Math.max(0, canvasSize.height - LEFT_RESERVE);
  const xTicks = linkMode ? [] : ticksFor(viewport, 'x', topWidth);
  const yTicks = linkMode ? [] : ticksFor(viewport, 'y', leftHeight);
  // 视口中心在两条标尺上的索引（与 HUD 的 x / y 读数同源）
  const centerScreenX = canvasSize.width / 2;
  const centerScreenY = canvasSize.height / 2;

  return (
    <>
      {!linkMode && (
        <>
          {/* 上缘标尺：止于右上角读数 / 图例之前 */}
          <div
            className="pointer-events-none absolute left-0 top-0 hidden overflow-hidden border-b border-r border-line-800 bg-surface-900/90 lg:block"
            style={{ width: topWidth, height: RULER }}
          >
            <RulerTicks ticks={xTicks} axis="x" length={topWidth} />
            {centerScreenX < topWidth - 2 ? (
              <span
                className="absolute inset-y-0 w-px bg-primary-400/60"
                style={{ left: centerScreenX }}
              />
            ) : null}
          </div>
          {/* 左缘标尺：止于左下角流控条之上 */}
          <div
            className="pointer-events-none absolute left-0 top-0 hidden overflow-hidden border-b border-r border-line-800 bg-surface-900/90 lg:block"
            style={{ width: RULER, height: leftHeight }}
          >
            <RulerTicks ticks={yTicks} axis="y" length={leftHeight} />
            {centerScreenY < leftHeight - 2 ? (
              <span
                className="absolute inset-x-0 h-px bg-primary-400/60"
                style={{ top: centerScreenY }}
              />
            ) : null}
          </div>
          {/* 左上角块：准星压住两条标尺的交点 */}
          <div
            className="pointer-events-none absolute left-0 top-0 z-10 hidden h-[18px] w-[18px] items-center justify-center border-b border-r border-line-800 bg-surface-900 lg:flex"
          >
            <Crosshair className="h-[9px] w-[9px]" />
          </div>
        </>
      )}

      {/* 坐标 HUD：贴在左缘标尺旁、左下角流向控制条的上方 */}
      <div
        className="pointer-events-none absolute bottom-[60px] left-3 flex items-center gap-1.5 rounded-[3px] border border-line-800 bg-surface-900/85 px-2 py-1.5 font-mono text-[10px] leading-none whitespace-nowrap text-ink-400 lg:left-[26px]"
      >
        <Crosshair className="h-[9px] w-[9px]" />
        <span className="flex items-baseline gap-1">
          <span className="text-ink-500">x</span>
          <span className="inline-block min-w-[4ch] text-right text-ink-100 tabular-nums">
            {centerX}
          </span>
        </span>
        <span className="flex items-baseline gap-1">
          <span className="text-ink-500">y</span>
          <span className="inline-block min-w-[4ch] text-right text-ink-100 tabular-nums">
            {centerY}
          </span>
        </span>
        <span className="h-[10px] w-px bg-surface-800" />
        <span className="flex items-baseline gap-1">
          <span className="text-ink-500">缩放</span>
          <span className="inline-block min-w-[4ch] text-right text-ink-200 tabular-nums">
            {zoom}%
          </span>
        </span>
        <span className="h-[10px] w-px bg-surface-800" />
        <span className="flex items-baseline gap-1">
          <span className={snapEnabled ? 'text-ink-500' : 'text-ink-600'}>吸附</span>
          <span
            className={
              snapEnabled
                ? 'text-primary-300 tabular-nums'
                : 'text-ink-500'
            }
          >
            {snapEnabled ? GRID_SIZE : '关'}
          </span>
        </span>
        <span className="flex items-baseline gap-1">
          <span className="text-ink-500">网格</span>
          <span className="text-ink-400 tabular-nums">{GRID_SIZE}</span>
        </span>
      </div>
    </>
  );
}

/**
 * 细节分级阈值：与 render/draw.ts 的 LOD_STRUCTURE / LOD_DETAIL 保持一致。
 * 渲染层当前是模块内常量；这里显式导出，改动任何一处都要同步另一处。
 */
export const C1_LOD_STRUCTURE = 0.18;
export const C1_LOD_DETAIL = 0.45;

export type C1LodLevel = 'structure' | 'standard' | 'detail';

export interface C1LodInfo {
  level: C1LodLevel;
  label: string;
  /** 细节档位 0 / 1 / 2：0=结构，1=标准，2=细节 */
  tier: 0 | 1 | 2;
}

/** 按真实缩放 k 取当前 LOD 档位（与渲染层同一组阈值）。 */
export function c1LodInfo(k: number): C1LodInfo {
  if (k < C1_LOD_STRUCTURE) return { level: 'structure', label: '结构', tier: 0 };
  if (k < C1_LOD_DETAIL) return { level: 'standard', label: '标准', tier: 1 };
  return { level: 'detail', label: '细节', tier: 2 };
}

/**
 * LOD 仪器条：显示当前细节分级（结构 / 标准 / 细节）与真实缩放百分比。
 * 只读、不占指针事件；由 C1Workbench 放在非 aria-hidden 的控件层，供读屏与键盘用户获取缩放上下文。
 */
export function C1LodChip(): ReactNode {
  const viewport = useApp((s) => s.viewport);
  const zoom = Math.round((viewport.k || 1) * 100);
  const lod = c1LodInfo(viewport.k || 1);
  return (
    <div
      data-c1-lod-chip
      data-c1-lod-level={lod.level}
      title={`细节分级 LOD：${lod.label} · 缩放 ${zoom}%`}
      className="pointer-events-none inline-flex items-center gap-1.5 rounded-[3px] border border-line-700 bg-surface-900/95 px-2 py-1 font-mono text-[10px] leading-none whitespace-nowrap text-ink-400 shadow-lg"
    >
      <span className="tracking-[0.08em] text-ink-500">LOD</span>
      <span data-c1-lod-label className="font-semibold text-primary-300">
        {lod.label}
      </span>
      <span aria-hidden="true" className="flex h-[10px] items-end gap-[2px]">
        {[0, 1, 2].map((tier) => (
          <span
            key={tier}
            className={`w-[3px] rounded-[1px] ${tier <= lod.tier ? 'bg-primary-400' : 'bg-line-700'}`}
            style={{ height: 4 + tier * 3 }}
          />
        ))}
      </span>
      <span className="h-[10px] w-px bg-line-700" />
      <span className="inline-block min-w-[4ch] text-right tabular-nums text-ink-200">
        {zoom}%
      </span>
    </div>
  );
}
