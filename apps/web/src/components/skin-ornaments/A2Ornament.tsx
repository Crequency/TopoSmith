/**
 * A2Ornament — A2 瑞士网格签名装饰。
 *
 * 左上：反相「FIG. 01」图版标签（红方块 + 场景名 + 缩放），零圆角硬边；
 * 左下：巨型「01」图版号，低对比，避开底部流向控制条（bottom-14 = 56px > 控制条高度）。
 * 纯装饰：宿主已 pointer-events-none / aria-hidden；窄屏隐藏，不参与命中与布局。
 */
import type { ReactNode } from 'react';
import { useApp } from '../../state/store';

export function A2Ornament(): ReactNode {
  const scenarioName = useApp((s) => s.scenario.name);
  const zoomPercent = useApp((s) => Math.round(s.viewport.k * 100));
  // 连线模式会在左上角弹出提示条；此时收起标签，避免压住提示（或下移后压住首张设备卡）
  const linkMode = useApp((s) => s.linkMode);

  return (
    <>
      {/* 左上：瑞士网格图版标签（反相墨块；A2 浅色 = 黑底白字，深色 = 纸白底黑字） */}
      <div
        className={`pointer-events-none absolute top-4 left-4 hidden max-w-[min(380px,calc(100%_-_17rem))] items-stretch bg-slate-100 text-slate-950 ${
          linkMode ? '' : 'xl:flex'
        }`}
      >
        <span className="flex shrink-0 items-center gap-1.5 py-1 pl-2 pr-2 font-mono text-[10px] leading-none font-bold tracking-[0.12em]">
          <span aria-hidden="true" className="inline-block h-2 w-2 shrink-0 bg-rose-500" />
          FIG. 01
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2 border-l border-slate-950/25 py-1 pr-2 pl-2.5">
          <span className="min-w-0 truncate text-[11px] leading-none font-semibold tracking-[0.01em]">
            {scenarioName}
          </span>
          <span className="shrink-0 font-mono text-[10px] leading-none tabular-nums opacity-60">
            {zoomPercent}%
          </span>
        </span>
      </div>

      {/* 左下：巨型图版号（低对比；bottom-14 让开最低 44px 的流向控制条） */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-14 left-4 hidden font-sans text-[200px] leading-none font-bold tracking-[-0.06em] text-slate-500 opacity-[0.13] select-none lg:block xl:text-[220px]"
      >
        01
      </div>
    </>
  );
}