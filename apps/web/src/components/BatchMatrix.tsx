/**
 * 批量可达性矩阵（FR-21）
 *
 * 设备视角：一组源 × 一组目标，一次跑出红绿矩阵。
 *  · 单元格：通（绿 ✓）/ 不通（红 + 原因码代号），点开复用 ping 的 DiagResult 证据链；
 *  · 失败按原因码聚合一行（如「12 对不通：9 对 VLAN_MISMATCH、3 对 NO_GATEWAY」）；
 *  · 规模上限由引擎强制（超限拒绝并提示缩小范围），这里只提前把对数显示出来；
 *  · 导出 CSV 由 lib/batch-csv.ts 的纯函数生成。
 *
 * 样式全部是 Tailwind 内联类名；没有新增语义 CSS 类，也没有 @apply。
 */

import { useMemo, useState, type ReactNode } from 'react';
import {
  MAX_BATCH_PAIRS,
  REASON_TITLE,
  addressesOf,
  type BatchCell,
  type BatchMatrix as BatchMatrixData,
} from '@toposmith/anvil';
import { batchMatrixToCsv } from '../lib/batch-csv';
import { Icon, uiIcon, type UiIconName } from '../lib/icons';
import { useApp } from '../state/store';
import { DiagResultView } from './Diagnostics';
import { Button } from './ui';

/** 搜索列表一次最多渲染多少行（810 台场景下保持侧栏可交互） */
const MAX_PICKER_ROWS = 80;

/** 失败原因码在单元格里的单字符代号（A/B/C…，与图例一一对应） */
function reasonTag(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

export function BatchMatrix() {
  const world = useApp((s) => s.world);
  const scenario = useApp((s) => s.scenario);
  const batch = useApp((s) => s.batch);
  const setBatchSources = useApp((s) => s.setBatchSources);
  const setBatchTargets = useApp((s) => s.setBatchTargets);
  const runBatch = useApp((s) => s.runBatch);

  const [open, setOpen] = useState(true);
  const [selectedPair, setSelectedPair] = useState<{ srcId: string; dstId: string } | null>(null);

  const srcCount = batch.srcIds.length;
  const dstCount = batch.dstIds.length;
  const pairCount = srcCount * dstCount;
  const overLimit = pairCount > MAX_BATCH_PAIRS;
  const stale = batch.result !== null && batch.ranOn !== scenario.updatedAt;

  const selectedCell = useMemo(() => {
    if (!batch.result || !selectedPair) return undefined;
    return batch.result.cells.find(
      (cell) => cell.srcId === selectedPair.srcId && cell.dstId === selectedPair.dstId,
    );
  }, [batch.result, selectedPair]);

  const pick = (srcId: string, dstId: string) => {
    setSelectedPair((current) =>
      current && current.srcId === srcId && current.dstId === dstId ? null : { srcId, dstId },
    );
  };

  const downloadCsv = () => {
    if (!batch.result) return;
    const csv = batchMatrixToCsv(batch.result);
    // 带 BOM：Excel 直接双击打开时中文表头不会乱码（纯函数本身不掺 BOM）
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'toposmith-batch-matrix.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="flex flex-col gap-2">
      <header className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-semibold text-ink-300 hover:bg-surface-800/60"
        >
          <span className="w-3 text-ink-500">{open ? '▾' : '▸'}</span>
          批量可达性
        </button>
        <span className="text-[10px] text-ink-500">源 × 目标矩阵</span>
        {batch.result && (
          <span
            className={`ml-auto shrink-0 text-[10px] ${
              batch.result.failCount > 0 ? 'text-danger-300' : 'text-success-300'
            }`}
          >
            通 {batch.result.okCount} / 不通 {batch.result.failCount}
          </span>
        )}
      </header>

      {open && (
        <>
          <DevicePicker
            label="源设备"
            selectedIds={batch.srcIds}
            onChange={setBatchSources}
            world={world}
          />
          <DevicePicker
            label="目标设备"
            selectedIds={batch.dstIds}
            onChange={setBatchTargets}
            world={world}
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="primary"
              icon="play"
              onClick={runBatch}
              disabled={batch.running}
              title="按当前源与目标计算可达性矩阵"
            >
              {batch.running ? '计算中…' : '运行矩阵'}
            </Button>
            <Button
              icon="download"
              onClick={downloadCsv}
              disabled={!batch.result}
              title="导出当前矩阵为 CSV（src 名称、src id、dst 名称、dst ip、ok、reason code、首错 detail）"
            >
              导出 CSV
            </Button>
            <span className={`ml-auto text-[10px] ${overLimit ? 'text-danger-300' : 'text-ink-500'}`}>
              {srcCount} × {dstCount} = {pairCount} 对
              {overLimit ? `（上限 ${MAX_BATCH_PAIRS}）` : ''}
            </span>
          </div>

          {overLimit && (
            <p className="rounded border border-danger-800 bg-danger-500/10 px-2 py-1 text-[10px] leading-snug text-danger-200">
              已超过 {MAX_BATCH_PAIRS} 对上限，运行会被拒绝。请用搜索缩小源 / 目标范围（按机房、网段或设备名前缀筛）。
            </p>
          )}

          {batch.running && (
            <p className="rounded border border-primary-800 bg-primary-500/10 px-2 py-1 text-[10px] leading-snug text-primary-200">
              正在计算 {pairCount} 对（同步计算，期间界面无响应；810 台场景 400 对约 2–3 秒）。
            </p>
          )}

          {batch.rejected && (
            <p className="rounded border border-warning-800 bg-warning-500/10 px-2 py-1 text-[10px] leading-snug text-warning-200">
              上次运行被拒绝：{batch.rejected.pairCount} 对超过上限 {batch.rejected.maxPairs}。请缩小范围后重跑。
            </p>
          )}

          {stale && (
            <p className="rounded border border-warning-800 bg-warning-500/10 px-2 py-1 text-[10px] leading-snug text-warning-200">
              拓扑已改动，下方矩阵来自改动之前 —— 请重新运行。
            </p>
          )}

          {batch.result ? (
            <MatrixView
              matrix={batch.result}
              durationMs={batch.durationMs}
              selected={selectedPair}
              onPick={pick}
            />
          ) : (
            <p className="text-[10px] leading-snug text-ink-500">
              选好源与目标后点「运行矩阵」。失败会按原因码聚合，点任一单元格可展开该对的完整证据链。
            </p>
          )}

          {selectedCell && selectedPair && (
            <div className="overflow-hidden rounded-lg border border-line-800 bg-surface-950/40">
              <div className="flex items-center gap-2 border-b border-line-800 px-2 py-1.5">
                <span className="min-w-0 truncate text-[10px] text-ink-400">
                  证据链：{selectedCell.srcName} → {selectedCell.dstName}
                  {selectedCell.dstIp ? `（${selectedCell.dstIp}）` : '（无地址）'}
                </span>
                <code
                  className={`ml-auto shrink-0 font-mono text-[10px] ${
                    selectedCell.ok ? 'text-success-300' : 'text-danger-300'
                  }`}
                >
                  {selectedCell.reason}
                </code>
                <button
                  type="button"
                  onClick={() => setSelectedPair(null)}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded border border-line-700 px-1.5 py-0.5 text-[10px] text-ink-400 hover:border-primary-600 hover:text-primary-300"
                >
                  <Icon node={uiIcon('close')} size={10} className="shrink-0" />
                  关闭
                </button>
              </div>
              <DiagResultView result={selectedCell.result} />
            </div>
          )}
        </>
      )}
    </section>
  );
}

/* ────────────────────────────── 设备多选 ────────────────────────────── */

function DevicePicker({
  label,
  selectedIds,
  onChange,
  world,
}: {
  label: string;
  selectedIds: string[];
  onChange: (deviceIds: string[]) => void;
  world: ReturnType<typeof useApp.getState>['world'];
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const addressableIds = useMemo(
    () => world.ordered.filter((device) => world.addresses.has(device.id)).map((device) => device.id),
    [world],
  );

  const matches = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return world.ordered;
    return world.ordered.filter((device) => {
      if (device.name.toLowerCase().includes(keyword)) return true;
      if (device.id.toLowerCase().includes(keyword)) return true;
      return addressesOf(world, device.id).some((address) => address.ip.includes(keyword));
    });
  }, [world, query]);

  const shown = matches.slice(0, MAX_PICKER_ROWS);

  const setAll = (ids: string[], selected: boolean) => {
    if (selected) {
      onChange([...new Set([...selectedIds, ...ids])]);
      return;
    }
    const remove = new Set(ids);
    onChange(selectedIds.filter((id) => !remove.has(id)));
  };

  const union = (ids: string[]) => onChange([...new Set([...selectedIds, ...ids])]);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-medium text-ink-400">{label}</span>
        <span className="text-[10px] text-ink-500">已选 {selectedIds.length} 台</span>
        <button
          type="button"
          aria-label={`选择${label}`}
          onClick={() => setExpanded((value) => !value)}
          className="ml-auto inline-flex items-center gap-0.5 rounded border border-line-700 px-1.5 py-0.5 text-[10px] text-ink-400 hover:border-primary-600 hover:text-primary-300"
        >
          <Icon node={uiIcon(expanded ? 'chevron-up' : 'chevron-down')} size={10} className="shrink-0" />
          {expanded ? '收起' : '选择'}
        </button>
      </div>

      {expanded && (
        <div className="rounded border border-line-800 bg-surface-950/60 p-1.5">
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索名称 / id / IP"
            aria-label={`搜索${label}`}
            className="w-full rounded border border-line-700 bg-surface-950 px-1.5 py-1 text-[11px] text-ink-100 outline-none focus:border-primary-500"
          />
          <div className="mt-1 flex flex-wrap gap-1">
            <MiniButton icon="select-all" onClick={() => union(matches.map((device) => device.id))}>
              全选筛选结果（{matches.length}）
            </MiniButton>
            <MiniButton icon="select-all" onClick={() => union(addressableIds)}>
              全选有地址（{addressableIds.length}）
            </MiniButton>
            <MiniButton
              icon="close"
              onClick={() => setAll(matches.map((device) => device.id), false)}
            >
              取消筛选结果
            </MiniButton>
            <MiniButton icon="clear" onClick={() => onChange([])}>
              清空
            </MiniButton>
          </div>
          <div className="mt-1 max-h-40 overflow-y-auto">
            {shown.map((device) => {
              const ip = addressesOf(world, device.id)[0]?.ip;
              return (
                <label
                  key={device.id}
                  className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 hover:bg-surface-800/60"
                >
                  <input
                    type="checkbox"
                    className="size-3 shrink-0 accent-primary-500"
                    checked={selectedSet.has(device.id)}
                    onChange={() => setAll([device.id], !selectedSet.has(device.id))}
                  />
                  <span className="truncate text-[11px] text-ink-300">{device.name}</span>
                  <span className="ml-auto shrink-0 font-mono text-[9px] text-ink-500">
                    {ip ?? '（无地址）'}
                  </span>
                </label>
              );
            })}
            {matches.length > shown.length && (
              <p className="px-1 py-1 text-[10px] leading-snug text-ink-500">
                还有 {matches.length - shown.length} 台没显示，输入关键字缩小范围。
              </p>
            )}
            {matches.length === 0 && (
              <p className="px-1 py-1 text-[10px] text-ink-500">没有匹配的设备。</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MiniButton({
  children,
  onClick,
  icon,
}: {
  children: ReactNode;
  onClick: () => void;
  icon?: UiIconName;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-0.5 rounded border border-line-700 bg-surface-900 px-1 py-0.5 text-[9px] text-ink-400 hover:border-primary-600 hover:text-primary-300"
    >
      {icon && <Icon node={uiIcon(icon)} size={9} className="shrink-0" />}
      {children}
    </button>
  );
}

/* ────────────────────────────── 矩阵 ────────────────────────────── */

function MatrixView({
  matrix,
  durationMs,
  selected,
  onPick,
}: {
  matrix: BatchMatrixData;
  durationMs: number | null;
  selected: { srcId: string; dstId: string } | null;
  onPick: (srcId: string, dstId: string) => void;
}) {
  const cellMap = useMemo(() => {
    const map = new Map<string, BatchCell>();
    for (const cell of matrix.cells) map.set(`${cell.srcId}|${cell.dstId}`, cell);
    return map;
  }, [matrix]);

  const reasonTags = useMemo(() => {
    const map = new Map<string, string>();
    matrix.failuresByReason.forEach((group, index) => map.set(group.reason, reasonTag(index)));
    return map;
  }, [matrix]);

  return (
    <div className="flex flex-col gap-2">
      <div className="rounded border border-line-800 bg-surface-950/40 px-2 py-1.5 text-[11px] leading-snug text-ink-300">
        <div>
          共 {matrix.cells.length} 对 · 通 {matrix.okCount} · 不通 {matrix.failCount}
          {durationMs !== null ? ` · 耗时 ${durationMs} ms` : ''}
        </div>
        {matrix.failuresByReason.length > 0 && (
          <div className="mt-0.5 text-danger-200">
            {matrix.failCount} 对不通：
            {matrix.failuresByReason
              .map((group) => `${group.count} 对 ${group.reason}`)
              .join('、')}
          </div>
        )}
      </div>

      {matrix.cells.length === 0 ? (
        <p className="text-[10px] text-ink-500">当前选择没有可计算的对（源或目标为空）。</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded border border-line-800 bg-surface-950/40 p-1">
            <div className="inline-block">
              <div className="flex gap-px">
                <div className="w-24 shrink-0" />
                {matrix.targets.map((target, index) => (
                  <div
                    key={target.id}
                    className="flex size-4 shrink-0 items-center justify-center text-[8px] text-ink-500"
                    title={`目标 ${index + 1}：${target.name}${target.ip ? ` · ${target.ip}` : '（无地址）'}`}
                  >
                    {index + 1}
                  </div>
                ))}
              </div>
              {matrix.sources.map((source) => (
                <div key={source.id} className="flex gap-px">
                  <div
                    className="w-24 shrink-0 truncate pr-1 text-right text-[10px] leading-4 text-ink-400"
                    title={source.name}
                  >
                    {source.name}
                  </div>
                  {matrix.targets.map((target) => {
                    const cell = cellMap.get(`${source.id}|${target.id}`);
                    if (!cell) return <div key={target.id} className="size-4 shrink-0" />;
                    const isSelected =
                      selected?.srcId === source.id && selected?.dstId === target.id;
                    const tag = reasonTags.get(cell.reason) ?? '?';
                    return (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() => onPick(source.id, target.id)}
                        aria-label={`${source.name} → ${target.name}：${cell.ok ? '通' : `不通 ${cell.reason}`}`}
                        title={`${source.name} → ${target.name}${target.ip ? `（${target.ip}）` : '（无地址）'}：${
                          cell.ok ? '通' : `不通 · ${cell.reason} · ${REASON_TITLE[cell.reason] ?? cell.reason}`
                        }`}
                        /*
                         * 对比度（Issue #7 / review 6486795821 第 3 条）：8px 小字必须 ≥ 4.5:1。
                         * 原先的半透明 500/75、500/80 叠在 surface-950/40 上，在浅色与 B2 右栏等
                         * 多个皮肤下只有 3.7–4.4:1；改为实色：成功格用 success-900 底 + success-200 字、
                         * 失败格用 danger-800 底 + danger-50 字（hover 反色），全 12 个变体 ≥ 4.88:1。
                         * 由 scripts/check-contrast.mjs 的「矩阵格」门禁钉住。
                         */
                        className={`flex size-4 shrink-0 items-center justify-center rounded-sm text-[8px] font-semibold leading-none transition ${
                          cell.ok
                            ? 'bg-success-900 text-success-200 hover:bg-success-200 hover:text-success-900'
                            : 'bg-danger-800 text-danger-50 hover:bg-danger-50 hover:text-danger-800'
                        } ${isSelected ? 'ring-2 ring-primary-300' : ''}`}
                      >
                        {cell.ok ? '✓' : tag}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {matrix.failuresByReason.length > 0 && (
            <ul className="flex flex-col gap-0.5 text-[10px] leading-snug text-ink-400">
              {matrix.failuresByReason.map((group, index) => (
                <li key={group.reason}>
                  <span className="mr-1 inline-flex size-4 items-center justify-center rounded-sm bg-danger-800 font-mono text-[8px] font-semibold text-danger-50">
                    {reasonTag(index)}
                  </span>
                  <code className="font-mono text-danger-200">{group.reason}</code>
                  <span className="text-ink-500">
                    {' '}· {REASON_TITLE[group.reason] ?? group.reason} · {group.count} 对
                  </span>
                </li>
              ))}
            </ul>
          )}

          <details className="text-[10px] text-ink-500">
            <summary className="cursor-pointer hover:text-ink-300">
              目标索引（{matrix.targets.length} 台）
            </summary>
            <ol className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5">
              {matrix.targets.map((target, index) => (
                <li key={target.id} className="truncate" title={`${target.name} ${target.ip ?? '（无地址）'}`}>
                  <span className="font-mono text-ink-600">{index + 1}.</span> {target.name}
                  <span className="ml-1 font-mono text-ink-600">{target.ip ?? '（无地址）'}</span>
                </li>
              ))}
            </ol>
          </details>

          <p className="text-[10px] leading-snug text-ink-500">
            行 = 源设备、列 = 目标设备；红格里的字母对应上方失败原因码。点击任一格展开该对的完整证据链。
          </p>
        </>
      )}
    </div>
  );
}
