/**
 * B4Ornament — B4 蓝图工作台签名装饰（M3）。
 *
 * 蓝图图纸语言：内收 8/11px 的双线图框、上缘 A–H 与左缘 1–6 坐标分格 + 刻度、
 * 左上角「校核 / CHECK SHEET」校核单（真实场景名 / 设备·链路数 / 引擎 / 判定）
 * 与压角的绿色校核章（-2deg）。
 *
 * 纯装饰：宿主已 pointer-events-none / aria-hidden；不参与布局 / 命中 / 几何。
 * 避让：图框收在 11px 以内，让开自 12px 起的右上图例 / 右下帮助 / 左下流向条；
 * 上缘标尺右端预留 TOP_RESERVE 以避开右上角读数、图例与选中提示；
 * 连线模式时上缘标尺收起、校核单下移；< 1280px 隐藏校核单，< 1024px 隐藏上缘标尺。
 */
import type { ReactNode } from 'react';
import { useApp } from '../../state/store';

/** 上缘坐标分格 A–H（蓝图图框惯例）。 */
const COLUMN_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
/** 左缘坐标分格 1–6。 */
const ROW_LABELS = ['1', '2', '3', '4', '5', '6'] as const;

/**
 * 上缘标尺右端预留（px）：右上角「设备 / 链路 / 缩放」读数 + 速率图例 + 选中提示 + 12px 边距，
 * 并为大场景（如 810 台设备）的较长计数留余量。
 */
const TOP_RESERVE = 260;

/** 判定行的三种状态（checkbox 小方格 + 文字）。 */
const VERDICT = {
  ok: { text: '通过', tone: 'text-success-300', box: 'border-success-500/70', glyph: '✓' },
  fail: { text: '未通过', tone: 'text-danger-400', box: 'border-danger-400/70', glyph: '✕' },
  idle: { text: '未运行', tone: 'text-ink-400', box: 'border-line-500/60', glyph: '' },
} as const;

/** 上缘坐标标尺：分格刻度从图框顶边向内生长，A–H 居中；右端止于右上浮层之前。 */
function TopRuler(): ReactNode {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-[8px] left-[8px] hidden h-[19px] lg:block"
      style={{ right: TOP_RESERVE }}
    >
      {COLUMN_LABELS.map((label, index) => (
        <span
          key={label}
          className="absolute top-0 h-[4px] w-px bg-surface-700/80"
          style={{ left: (index / COLUMN_LABELS.length) * 100 + '%' }}
        />
      ))}
      <span className="absolute top-0 right-0 h-[4px] w-px bg-surface-700/80" />
      {/* 分格内细分刻度（1/4 分格），蓝图草图的制图细节 */}
      {COLUMN_LABELS.map((label, index) =>
        [0.25, 0.5, 0.75].map((fraction) => (
          <span
            key={label + fraction}
            className="absolute top-0 h-[2px] w-px bg-surface-700/45"
            style={{ left: ((index + fraction) / COLUMN_LABELS.length) * 100 + '%' }}
          />
        )),
      )}
      <div className="absolute inset-x-0 top-[9px] flex font-mono text-[9px] leading-[10px] text-ink-500">
        {COLUMN_LABELS.map((label) => (
          <span key={label} className="flex-1 text-center">
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** 左缘坐标标尺：分格刻度从图框左边向内生长，1–6 居中；底部 14px 止于流向条上方。 */
function LeftRuler(): ReactNode {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-[28px] bottom-[14px] left-[8px] w-[16px]"
    >
      {ROW_LABELS.map((label, index) => (
        <span
          key={label}
          className="absolute left-0 h-px w-[4px] bg-surface-700/80"
          style={{ top: (index / ROW_LABELS.length) * 100 + '%' }}
        />
      ))}
      <span className="absolute bottom-0 left-0 h-px w-[4px] bg-surface-700/80" />
      {/* 行内细分刻度（1/4 分格） */}
      {ROW_LABELS.map((label, index) =>
        [0.25, 0.5, 0.75].map((fraction) => (
          <span
            key={label + fraction}
            className="absolute left-0 h-px w-[2px] bg-surface-700/45"
            style={{ top: ((index + fraction) / ROW_LABELS.length) * 100 + '%' }}
          />
        )),
      )}
      <div className="absolute inset-y-0 left-[5px] flex w-[11px] flex-col font-mono text-[9px] leading-none text-ink-500">
        {ROW_LABELS.map((label) => (
          <span key={label} className="flex flex-1 items-center justify-center">
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** 校核单的一行：蒙纳标签列 + 细线分隔的取值列。 */
function SheetRow({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div className="flex border-t border-line-700/60">
      <span className="w-[40px] shrink-0 border-r border-line-700/60 px-2 py-[5px] text-[9px] leading-none tracking-[0.18em] text-ink-500">
        {label}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-[5px] text-[10px] leading-none text-ink-200">
        {children}
      </span>
    </div>
  );
}

export function B4Ornament(): ReactNode {
  const scenarioName = useApp((s) => s.scenario.name);
  const deviceCount = useApp((s) => s.scenario.devices.length);
  const cableCount = useApp((s) => s.scenario.cables.length);
  const diagOk = useApp((s) => (s.diag.result ? s.diag.result.ok : null));
  // 连线模式时画布左上角有一条提示条（left-3 top-3）：校核单下移、上缘标尺收起，避免叠字。
  const linkMode = useApp((s) => s.linkMode);

  const verdict = diagOk === null ? VERDICT.idle : diagOk ? VERDICT.ok : VERDICT.fail;

  return (
    <>
      {/*
       * 蓝图水洗：低透明度蓝墨只压在画布外沿 20px 内（不压卡片 / 端口 / 标签的可用区），
       * pointer-events-none 让命中测试直接穿透到 CANVAS。
       */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[12px] bg-[linear-gradient(180deg,var(--skin-sky-500)_0%,transparent_100%)] opacity-[0.16]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[12px] bg-[linear-gradient(0deg,var(--skin-sky-500)_0%,transparent_100%)] opacity-[0.16]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[12px] bg-[linear-gradient(90deg,var(--skin-sky-500)_0%,transparent_100%)] opacity-[0.16]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-[12px] bg-[linear-gradient(270deg,var(--skin-sky-500)_0%,transparent_100%)] opacity-[0.16]"
      />

      {/* 双线图框：外框 / 内框都收在 11px 以内，让开自 12px 起的三个交互浮层 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[8px] border border-line-500/55"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[11px] border border-line-700/60"
      />

      {!linkMode && <TopRuler />}
      <LeftRuler />

      {/* 制图注记：图号 / 修订 / 比例，压在右下内框线之上，让开右侧帮助按钮 */}
      {!linkMode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[52px] bottom-[13px] hidden items-center gap-1.5 font-mono text-[7px] leading-none tracking-[0.12em] text-ink-500 min-[1500px]:flex"
        >
          <span className="text-ink-500/60">DWG</span>
          <span>TS-2026-12-23</span>
          <span className="text-ink-500/60">·</span>
          <span>REV B</span>
          <span className="text-ink-500/60">·</span>
          <span>SCALE 1:1</span>
        </div>
      )}

      {/*
       * 校核单：蓝图上的「CHECK SHEET」纸卡，不是 dashboard 卡片 ——
       * 直角、硬投影、蒙纳分格、细线表格，压一枚 -2deg 的绿色校核章。
       * 右上角被图例/读数占用；左上角是默认场景的「云 / 互联网」卡片 —— 因此放在左下角、
       * 流向控制条上方（与 A1 图签同一避让位置）。< 1280px 隐藏。
       */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-16 left-7 hidden w-[184px] border border-line-700 bg-surface-900/90 xl:block"
        style={{ boxShadow: '3px 3px 0 0 rgba(0, 0, 0, 0.16)' }}
      >
        {/* 表头：校核 / CHECK SHEET + 图号 */}
        <div className="flex items-center justify-between gap-2 px-2 py-[6px]">
          <div className="flex min-w-0 items-baseline gap-1">
            <span className="text-[10px] font-semibold leading-none tracking-[0.16em] text-ink-300">
              校核
            </span>
            <span className="whitespace-nowrap font-mono text-[7px] leading-none tracking-[0.1em] text-ink-500">
              / CHECK SHEET
            </span>
          </div>
          <span className="shrink-0 font-mono text-[7px] leading-none tracking-[0.06em] text-ink-500">
            NO. B4-01
          </span>
        </div>

        {/* 图名：真实场景名，过长截断（title 保留全文） */}
        <SheetRow label="图名">
          <span className="min-w-0 truncate text-[10px] leading-[13px] text-ink-200" title={scenarioName}>
            {scenarioName}
          </span>
        </SheetRow>

        {/* 规模：真实设备 / 链路数 */}
        <SheetRow label="设备">
          <span className="whitespace-nowrap tabular-nums">
            {deviceCount} 台 <span className="text-ink-500">/</span> 链路 {cableCount}
          </span>
        </SheetRow>

        <SheetRow label="引擎">
          <span className="whitespace-nowrap">确定性引擎</span>
        </SheetRow>

        {/* 判定：诊断结果（未跑过诊断时如实显示「未运行」） */}
        <SheetRow label="判定">
          <span
            className={'flex h-[11px] w-[11px] shrink-0 items-center justify-center border font-mono text-[8px] leading-none ' + verdict.box + ' ' + verdict.tone}
          >
            {verdict.glyph}
          </span>
          <span className={'leading-none ' + verdict.tone}>{verdict.text}</span>
        </SheetRow>

        {/* 绿色校核章：压在纸卡右下角，-2deg 手盖感；双线框 + 硬底 */}
        <div className="pointer-events-none absolute -right-2 -bottom-3 -rotate-2 border border-success-500/60 bg-surface-900/90 p-[2px]">
          <div className="flex items-center gap-1.5 border border-success-500/40 px-1.5 py-[3px] text-success-300">
            <span className="font-mono text-[12px] leading-none font-bold">✓</span>
            <span className="flex flex-col gap-[2px] leading-none">
              <span className="text-[9px] font-semibold tracking-[0.18em]">校核</span>
              <span className="font-mono text-[6px] tracking-[0.1em] opacity-80">CHECKED</span>
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
