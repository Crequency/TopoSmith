/**
 * A1Ornament — A1 测绘图签名装饰。
 *
 * 纸面测绘图纸：双线墨框 + 四角朱批裁切标记、上缘 / 左缘刻度尺（每 10px 次刻、
 * 每 50px 主刻 + 每 100px 小号 mono 数字）、左下角图签（图名 / 图号 / 比例 / 引擎，
 * 图名与比例取 store 里的真实场景名和当前缩放）。
 *
 * 纯装饰：宿主已 pointer-events-none / aria-hidden；不参与布局 / 命中 / 几何。
 * 避让：图框与角标都收在 11px 以内，让开从 12px 起的图例 / 帮助 / 流控；
 * 上缘标尺止于右上角读数与速率图例之前，左缘标尺止于图签之上；
 * 连线模式提示出现时收起标尺；< 1280px 隐藏图签，< 1024px 隐藏标尺。
 */
import type { ReactNode } from 'react';
import { useApp } from '../../state/store';

/** 上缘标尺右端预留（px）：右上角「设备 / 链路 / 缩放」读数 + 速率图例 + 12px 边距。 */
const TOP_RESERVE = 240;
/** 左缘标尺底端预留（px）：左下角图签（bottom-16 + 94px 高 + 12px 间距），也避开 42px 高的流控条。 */
const LEFT_RESERVE = 170;

/** 标尺主刻度编号（每 100px 一档；超出边界的由 overflow-hidden 裁掉）。 */
const RULER_LABELS = [0, 100, 200, 300, 400, 500, 600, 700];

/** 四角裁切 / 对位标记：只占 3–9px 的边距，不碰 12px 起的交互浮层。 */
const CORNER_MARKS = [
  'left-[3px] top-[3px] border-l border-t',
  'right-[3px] top-[3px] border-r border-t',
  'left-[3px] bottom-[3px] border-l border-b',
  'right-[3px] bottom-[3px] border-r border-b',
] as const;

/** 图签行首的朱批圈号（①②③ 用实心圆 + 数字，避免依赖字体里的圈号字形）。 */
function RowMark({ n }: { n: 1 | 2 | 3 }): ReactNode {
  return (
    <span
      aria-hidden="true"
      className="flex h-[11px] w-[11px] shrink-0 items-center justify-center rounded-full bg-rose-500 font-mono text-[7px] leading-none text-white"
    >
      {n}
    </span>
  );
}

/** 双线墨框 + 四角朱批裁切标记（整张图纸的「图框」）。 */
function SheetFrame(): ReactNode {
  return (
    <>
      <div className="pointer-events-none absolute inset-[7px] border border-slate-300/40" />
      <div className="pointer-events-none absolute inset-[11px] border border-slate-300/20" />
      {CORNER_MARKS.map((position) => (
        <span
          key={position}
          aria-hidden="true"
          className={`pointer-events-none absolute h-[6px] w-[6px] border-rose-500/75 ${position}`}
        />
      ))}
    </>
  );
}

/** 上缘刻度尺：底边为基线，刻度自基线向上生长（5px 次刻 / 9px 主刻）。 */
function TopRuler(): ReactNode {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-[11px] left-[11px] hidden h-[19px] overflow-hidden border-b border-r border-slate-300/45 bg-no-repeat font-mono text-[8px] leading-none text-slate-500/70 lg:block [background-image:repeating-linear-gradient(to_right,currentColor_0_1px,transparent_1px_10px),repeating-linear-gradient(to_right,currentColor_0_1px,transparent_1px_50px)] [background-position:0_100%,0_100%] [background-size:100%_5px,100%_9px]"
      style={{ right: TOP_RESERVE }}
    >
      {RULER_LABELS.map((label, index) => (
        <span
          key={label}
          className="absolute top-[1px] text-slate-500 tabular-nums"
          style={{ left: index * 100 + 4 }}
        >
          {label}
        </span>
      ))}
    </div>
  );
}

/** 左缘刻度尺：右边为基线，刻度自基线向左生长；数字竖排（阅读方向朝下）。 */
function LeftRuler(): ReactNode {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-[30px] left-[11px] hidden w-[19px] overflow-hidden border-b border-r border-slate-300/45 bg-no-repeat font-mono text-[8px] leading-none text-slate-500/70 lg:block [background-image:repeating-linear-gradient(to_bottom,currentColor_0_1px,transparent_1px_10px),repeating-linear-gradient(to_bottom,currentColor_0_1px,transparent_1px_50px)] [background-position:100%_0,100%_0] [background-size:5px_100%,9px_100%]"
      style={{ bottom: LEFT_RESERVE }}
    >
      {RULER_LABELS.map((label, index) => (
        <span
          key={label}
          className="absolute left-[2px] text-slate-500 tabular-nums [writing-mode:vertical-rl]"
          style={{ top: index * 100 + 4 }}
        >
          {label}
        </span>
      ))}
    </div>
  );
}

/** 左下角图签：图名 / 图号 + 比例 / 引擎；真实场景名截断，比例跟随 store 缩放。 */
function TitleBlock(): ReactNode {
  const scenarioName = useApp((s) => s.scenario.name);
  const zoomPercent = useApp((s) => Math.round(s.viewport.k * 100));

  return (
    <div className="pointer-events-none absolute bottom-16 left-4 hidden w-[272px] flex-col border border-slate-700 border-t-2 border-t-sky-500 bg-slate-900/95 text-slate-200 2xl:w-[316px] xl:flex">
      <div className="flex h-[19px] items-center gap-1.5 border-b border-slate-700/80 bg-slate-800/60 px-2">
        <span aria-hidden="true" className="h-[5px] w-[5px] shrink-0 bg-rose-500" />
        <span className="font-mono text-[8px] leading-none tracking-[0.14em] text-slate-300">
          A1 测绘图
        </span>
        <span className="ml-auto font-mono text-[7px] leading-none tracking-[0.16em] text-slate-500">
          SURVEY DRAFT
        </span>
      </div>
      <div className="flex h-6 items-center gap-1.5 border-b border-slate-700/70 px-2">
        <RowMark n={1} />
        <span className="w-7 shrink-0 font-mono text-[8px] leading-none tracking-[0.1em] text-slate-500">
          图名
        </span>
        <span className="min-w-0 flex-1 truncate text-[10px] leading-none font-medium text-slate-100">
          {scenarioName}
        </span>
      </div>
      <div className="flex h-6 items-center gap-1.5 border-b border-slate-700/70 px-2">
        <RowMark n={2} />
        <span className="w-7 shrink-0 font-mono text-[8px] leading-none tracking-[0.1em] text-slate-500">
          图号
        </span>
        <span className="font-mono text-[9px] leading-none tracking-[0.03em] text-sky-500">
          TS-A1-01
        </span>
        <span className="ml-auto font-mono text-[8px] leading-none tracking-[0.1em] text-slate-500">
          比例
        </span>
        <span className="w-[34px] text-right font-mono text-[9px] leading-none text-rose-500 tabular-nums">
          {zoomPercent}%
        </span>
      </div>
      <div className="flex h-6 items-center gap-1.5 px-2">
        <RowMark n={3} />
        <span className="w-7 shrink-0 font-mono text-[8px] leading-none tracking-[0.1em] text-slate-500">
          引擎
        </span>
        <span className="min-w-0 flex-1 truncate text-[10px] leading-none text-slate-200">
          确定性引擎 · 证据链
        </span>
      </div>
    </div>
  );
}

export function A1Ornament(): ReactNode {
  // 连线模式会在画布左上角弹出提示条；此时收起上 / 左标尺，避免叠字。
  const linkMode = useApp((s) => s.linkMode);

  return (
    <>
      <SheetFrame />
      {!linkMode && (
        <>
          <TopRuler />
          <LeftRuler />
        </>
      )}
      <TitleBlock />
    </>
  );
}
