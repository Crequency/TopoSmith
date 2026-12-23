/**
 * 场景对比（FR-89）
 *
 * 两块内容：
 *  1. **结构差异**：当前拓扑 vs 参照拓扑（导入的 JSON），设备 / 线缆逐项列出改了什么字段；
 *  2. **可达性影响**：同一批源-目标对在改动前后的通断变化（由通变不通 / 由不通变通 /
 *     不变但原因变了），直接回答"这次改动打破了什么"。
 *
 * 源与目标沿用批量可达性那一组选择 —— 它们是同一个问题，不重复造多选框。
 * 样式全部 Tailwind 内联类名。
 */

import { useRef, useState } from 'react';
import { REASON_TITLE, type PairImpact, type ReachabilityTransition } from '@toposmith/anvil';
import { parseScenarioJson } from '@toposmith/schema';
import { diffToCsv } from '../lib/diff-csv';
import { useApp } from '../state/store';
import { Button } from './ui';

const TRANSITION_STYLE: Record<ReachabilityTransition, { text: string; label: string }> = {
  broken: { text: 'text-danger-300', label: '由通变不通' },
  restored: { text: 'text-success-300', label: '由不通变通' },
  'still-ok': { text: 'text-ink-500', label: '仍可达' },
  'still-fail': { text: 'text-warning-300', label: '仍不可达' },
};

/** 只展示"有变化"的对；仍可达的海量行只是噪声，用汇总数字交代 */
function interesting(pair: PairImpact): boolean {
  return pair.transition !== 'still-ok';
}

export function ScenarioDiff() {
  const scenario = useApp((s) => s.scenario);
  const batch = useApp((s) => s.batch);
  const diff = useApp((s) => s.diff);
  const setDiffReference = useApp((s) => s.setDiffReference);
  const runDiff = useApp((s) => s.runDiff);
  const showToast = useApp((s) => s.showToast);

  const fileRef = useRef<HTMLInputElement>(null);
  /*
   * 内层不再默认折叠：这张卡片本身在侧栏里已经默认收起（panels.ts 的 DEFAULT_COLLAPSED），
   * 再叠一层折叠就等于"点开面板还是空的"，用户得连点两次才看到内容。
   */
  const [open, setOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);

  const stale = diff.result !== null && diff.ranOn !== scenario.updatedAt;

  const loadReference = async (file: File) => {
    const text = await file.text();
    try {
      // 复用导入校验：参照文件与正式导入同等对待（结构不合法就不该参与对比）。
      // 这里只校验、不落盘 —— 参照场景是"另一个宇宙"，不该覆盖当前拓扑。
      const check = parseScenarioJson(text);
      if (!check.ok) {
        showToast('参照场景校验失败：\n' + check.errors.join('\n'), 'error');
        return;
      }
      setDiffReference(check.scenario, file.name);
      showToast('已载入参照场景「' + check.scenario.name + '」，可以开始对比。', 'info');
    } catch (error) {
      showToast('参照场景解析失败：' + String(error), 'error');
    }
  };

  const downloadCsv = () => {
    if (!diff.result) return;
    const csv = diffToCsv(diff.result.diff, diff.result.impact);
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'toposmith-scenario-diff.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const pairs = diff.result?.impact.pairs ?? [];
  const visible = showAll ? pairs : pairs.filter(interesting);
  const counts = diff.result?.impact.counts;

  return (
    <section className="flex flex-col gap-2 p-3">
      <header className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-semibold text-ink-300 hover:bg-surface-800/60"
        >
          <span className="w-3 text-ink-500">{open ? '▾' : '▸'}</span>
          场景对比
        </button>
        <span className="text-[10px] text-ink-500">改动打破了什么</span>
        {counts && (
          <span
            className={`ml-auto shrink-0 text-[10px] ${
              counts.broken > 0 ? 'text-danger-300' : 'text-success-300'
            }`}
          >
            断 {counts.broken} / 复通 {counts.restored}
          </span>
        )}
      </header>

      {open && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              icon="scenario"
              onClick={() => fileRef.current?.click()}
              title="选择改动前的场景 JSON 作为参照"
            >
              {diff.reference ? '更换参照' : '选择参照场景'}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void loadReference(file);
                event.target.value = '';
              }}
            />
            <Button
              variant="primary"
              icon="play"
              onClick={runDiff}
              disabled={diff.running || !diff.reference}
              title="对比参照与当前拓扑（源与目标沿用批量可达性里的选择）"
            >
              {diff.running ? '计算中…' : '开始对比'}
            </Button>
            <Button
              icon="download"
              onClick={downloadCsv}
              disabled={!diff.result}
              title="导出差异与影响为 CSV"
            >
              导出 CSV
            </Button>
          </div>

          <p className="text-[10px] leading-snug text-ink-500">
            参照：{diff.reference ? (diff.referenceLabel ?? diff.reference.name) : '（未选择）'}
            {' · '}
            对比范围：{batch.srcIds.length} 源 × {batch.dstIds.length} 目标（在「批量可达性」里调整）
          </p>

          {diff.reference && (
            <p className="text-[10px] leading-snug text-ink-500">
              当前场景「{scenario.name}」共 {scenario.devices.length} 台 / {scenario.cables.length} 条链路；
              参照「{diff.reference.name}」共 {diff.reference.devices.length} 台 /{' '}
              {diff.reference.cables.length} 条链路。
            </p>
          )}

          {diff.rejected && (
            <p className="rounded border border-warning-800 bg-warning-500/10 px-2 py-1 text-[10px] leading-snug text-warning-200">
              上次对比被拒绝：{diff.rejected.pairCount} 对超过上限 {diff.rejected.maxPairs}。
              请在「批量可达性」里缩小源或目标范围。
            </p>
          )}

          {stale && (
            <p className="rounded border border-warning-800 bg-warning-500/10 px-2 py-1 text-[10px] leading-snug text-warning-200">
              当前拓扑已改动，下面结论来自改动之前 —— 请重新对比。
            </p>
          )}

          {diff.result ? (
            <>
              <div className="rounded-lg border border-line-800 bg-surface-950/40 p-2">
                <div className="mb-1 text-[10px] font-semibold text-ink-400">结构差异</div>
                <ul className="max-h-40 space-y-0.5 overflow-y-auto text-[10px] leading-snug">
                  {diff.result.diff.devices.length === 0 && diff.result.diff.cables.length === 0 && (
                    <li className="text-ink-500">没有结构差异。</li>
                  )}
                  {diff.result.diff.devices.map((device) => (
                    <li key={'d-' + device.id} className="text-ink-300">
                      <span className="text-ink-500">设备 </span>
                      {device.name}
                      <span className="ml-1 text-ink-500">
                        {device.kind === 'added' ? '新增' : device.kind === 'removed' ? '删除' : ''}
                        {device.fields.length > 0 ? '改：' + device.fields.join(' / ') : ''}
                      </span>
                    </li>
                  ))}
                  {diff.result.diff.cables.map((cable) => (
                    <li key={'c-' + cable.id} className="text-ink-300">
                      <span className="text-ink-500">线缆 </span>
                      {cable.id}
                      <span className="ml-1 text-ink-500">
                        {cable.kind === 'added' ? '新增' : cable.kind === 'removed' ? '删除' : ''}
                        {cable.fields.length > 0 ? '改：' + cable.fields.join(' / ') : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-line-800 bg-surface-950/40 p-2">
                <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold text-ink-400">
                  <span>可达性影响</span>
                  {counts && (
                    <span className="font-normal text-ink-500">
                      断 {counts.broken} · 复通 {counts.restored} · 仍通 {counts.stillOk} · 仍断{' '}
                      {counts.stillFail}
                      {counts.reasonChanged > 0 ? ` · 原因变了 ${counts.reasonChanged}` : ''}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAll((value) => !value)}
                    className="ml-auto rounded border border-line-700 px-1.5 py-0.5 text-[10px] font-normal text-ink-400 hover:border-primary-600 hover:text-primary-300"
                  >
                    {showAll ? '只看变化' : '看全部'}
                  </button>
                </div>
                <ul className="max-h-56 space-y-0.5 overflow-y-auto text-[10px] leading-snug">
                  {visible.length === 0 && (
                    <li className="text-ink-500">
                      所选范围内没有可达性变化 —— 这次改动不影响这些设备之间的连通性。
                    </li>
                  )}
                  {visible.map((pair) => {
                    const style = TRANSITION_STYLE[pair.transition];
                    return (
                      <li key={pair.srcId + '>' + pair.dstId} className="flex items-baseline gap-1">
                        <span className="min-w-0 truncate text-ink-300">
                          {pair.srcName} → {pair.dstName}
                        </span>
                        <span className={`shrink-0 ${style.text}`}>{style.label}</span>
                        {!pair.after && (
                          <span className="shrink-0 text-ink-500">
                            {REASON_TITLE[pair.afterReason]}
                          </span>
                        )}
                        {pair.reasonChanged && (
                          <span className="shrink-0 text-warning-300">
                            （原因 {pair.beforeReason} → {pair.afterReason}）
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          ) : (
            <p className="text-[10px] leading-snug text-ink-500">
              选一份改动前的场景 JSON 作为参照，点「开始对比」。对比会先列出结构与配置差异，
              再按当前源 / 目标范围给出"由通变不通 / 由不通变通"的对。
            </p>
          )}
        </>
      )}
    </section>
  );
}
