/**
 * B1Ornament — 示波器台（B1）签名装饰（M3）。
 *
 * 纯装饰层：画布左上角的 `CH 01 · LINK` 读数窗（真实节点 / 链路数 + 当前缩放）、
 * 横跨画布的极淡 CRT 扫描线，以及画布四角的小螺丝。由 SkinOrnaments 挂在
 * absolute inset-0 pointer-events-none 的容器里，不改布局 / 命中 / 几何。
 *
 * 颜色全部走皮肤 token：浅色 = 日间仪器（浅面板 + 深绿读数），深色 = 磷光 CRT。
 */
import type { ReactNode } from 'react';
import { useApp } from '../../state/store';

/**
 * 画布四角的螺丝 / 基准点：距边 5px，尺寸 5px。
 * 三处交互浮层都从 12px 起（右上图例 / 右下帮助 / 左下流向条），不会盖到它们。
 */
const CORNER_SCREW_POSITIONS = [
  'left-[5px] top-[5px]',
  'right-[5px] top-[5px]',
  'bottom-[5px] left-[5px]',
  'bottom-[5px] right-[5px]',
] as const;

export function B1Ornament(): ReactNode {
  const nodes = useApp((s) => s.world.ordered.length);
  const links = useApp((s) => s.world.links.length);
  const zoomPct = useApp((s) => Math.round(s.viewport.k * 100));
  // 连线模式时画布左上角有一条提示条；把读数窗让到它下面，避免叠字。
  const linkMode = useApp((s) => s.linkMode);

  return (
    <>
      {/* CRT 扫描线：1px 亮线 / 3px 周期，整体 5% 不透明度（emerald token 随明暗切换） */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,var(--skin-emerald-500)_0px,var(--skin-emerald-500)_1px,transparent_1px,transparent_3px)] opacity-[0.05]"
      />

      {/* 四角螺丝 / 基准点 */}
      {CORNER_SCREW_POSITIONS.map((position) => (
        <span
          key={position}
          aria-hidden="true"
          className={`pointer-events-none absolute h-[5px] w-[5px] rounded-full border border-line-600/70 bg-surface-800/70 shadow-[inset_0_0_0_1px_var(--skin-slate-950)] ${position}`}
        />
      ))}

      {/*
       * 读数窗。右栏默认宽度为 560px：视口 <1500px 时画布不足 ~700px，
       * 居中的 258px 读数窗会贴上右上角图例，因此更窄时整体隐藏（扫描线与螺丝保留）。
       * 连线模式的提示条在 left-3 top-3（高约 32px），此时窗下移到 top-[52px]。
       */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 hidden w-[258px] -translate-x-1/2 min-[1500px]:block ${
          linkMode ? 'top-[52px]' : 'top-3'
        }`}
      >
        {/* 四角括号（bezel） */}
        <span className="absolute -left-[3px] -top-[3px] h-[9px] w-[9px] border-l-2 border-t-2 border-success-500/70" />
        <span className="absolute -right-[3px] -top-[3px] h-[9px] w-[9px] border-r-2 border-t-2 border-success-500/70" />
        <span className="absolute -bottom-[3px] -left-[3px] h-[9px] w-[9px] border-b-2 border-l-2 border-success-500/70" />
        <span className="absolute -bottom-[3px] -right-[3px] h-[9px] w-[9px] border-b-2 border-r-2 border-success-500/70" />

        <div className="overflow-hidden rounded-[3px] border border-line-700 bg-surface-900/90 shadow-lg">
          {/* 表头：通道 / 链路 + 触发方式 */}
          <div className="flex items-center justify-between gap-2 border-b border-line-700/80 px-2.5 py-[5px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-success-400 shadow-[0_0_5px_var(--skin-emerald-500)]" />
              <span className="truncate font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-success-300">
                CH 01 <span className="text-success-300/60">·</span> LINK
              </span>
            </div>
            <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.1em] text-success-300/80">
              TRIG AUTO
            </span>
          </div>

          {/* 波形窗：网格 + 点线参考迹 + 主迹 + 触发标记（装饰，不表达数据） */}
          <div className="px-2.5 pt-1.5">
            <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.08em] text-success-300/70">
              <span>CH1 500mV</span>
              <span>2.5ms</span>
            </div>
            <svg
              viewBox="0 0 236 44"
              preserveAspectRatio="none"
              className="mt-1 block h-[44px] w-full text-success-300"
              fill="none"
              aria-hidden="true"
            >
              <g stroke="currentColor" strokeOpacity="0.14" strokeWidth="0.5">
                <path d="M0 11H236M0 22H236M0 33H236" />
                <path d="M33.7 0V44M67.4 0V44M101.1 0V44M134.9 0V44M168.6 0V44M202.3 0V44" />
              </g>
              <path
                d="M0 39 C14 35 28 43 42 39 S70 35 84 39 S112 43 126 39 S154 35 168 39 S196 43 210 39 S232 36 236 38"
                stroke="currentColor"
                strokeOpacity="0.45"
                strokeWidth="0.75"
                strokeDasharray="1.5 2.5"
              />
              <path
                d="M0 27 L8 27 L11 25.5 L14 27 L19 26 L22 27 L30 27 L33 25 L36 27.5 L41 27 L48 27 L52 26 L56 27.5 L60 27 L62 27 L63 10 L104 10 L105 12 L106 30 L109 35 L112 21 L116 30 L119 24 L123 28 L128 26.5 L134 27 L142 27 L146 25.5 L150 27.5 L155 27 L162 27 L166 25 L170 28 L175 27 L184 27 L188 25.5 L192 27.5 L198 27 L205 27 L209 25.5 L213 27 L220 27 L224 26 L228 27.5 L236 27"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {/* 触发点标记（琥珀，与 TRIG AUTO 呼应） */}
              <path d="M63 0 L66 4.2 L60 4.2 Z" className="text-warning-400" fill="currentColor" />
            </svg>
          </div>

          {/* 读数：真实节点 / 链路数 + 当前缩放 */}
          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-line-700/80 px-2.5 py-[5px] font-mono text-[9px] tracking-[0.06em] text-success-300/80">
            <span className="whitespace-nowrap">
              NODES <span className="font-semibold text-success-300">{nodes}</span>
              <span className="mx-1 text-success-300/50">·</span>
              LINKS <span className="font-semibold text-success-300">{links}</span>
            </span>
            <span className="whitespace-nowrap">
              ZOOM <span className="font-semibold text-success-300">{zoomPct}%</span>
            </span>
          </div>

          {/* 底边刻度尺（装饰） */}
          <div className="h-[3px] w-full bg-[repeating-linear-gradient(90deg,var(--skin-emerald-500)_0px,var(--skin-emerald-500)_1px,transparent_1px,transparent_6px)] opacity-40" />
        </div>
      </div>
    </>
  );
}
