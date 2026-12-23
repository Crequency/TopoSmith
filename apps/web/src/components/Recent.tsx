/**
 * 最近（A2 / 左栏第三页）
 *
 * 按"最近查看"顺序列出选中过 / 定位过的设备（最新在前）。记录由 store 的
 * `applySelection` 统一维护（画布点选、Ctrl 多选、端口选择、节点树 / 最近页定位都会更新），
 * 这里只负责两件事：点一行 = 选中并居中到它；清空 = 丢弃记录（不改拓扑，不进撤销栈）。
 *
 * 记录的设备可能已经不在当前场景（例如别处的存档 / 旧布局）：store 会在场景变更时
 * 剔除，这里再按 `world.devices` 兜一层，绝不让空行或已删设备出现。
 */

import { DEVICE_KIND_LABEL, DEVICE_SUBTYPE_LABEL } from '@toposmith/schema';
import { deviceIcon, Icon, uiIcon } from '../lib/icons';
import { useApp } from '../state/store';

export function Recent() {
  const world = useApp((s) => s.world);
  const selection = useApp((s) => s.selection);
  const recentDevices = useApp((s) => s.uiLayout.recentDevices);
  const focusDevice = useApp((s) => s.focusDevice);
  const clearRecentDevices = useApp((s) => s.clearRecentDevices);

  const rows = recentDevices.flatMap((deviceId) => {
    const device = world.devices.get(deviceId);
    return device ? [device] : [];
  });

  return (
    <div data-testid="recent-page" className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-start justify-between gap-2 border-b border-line-800 px-3 py-2">
        <p className="min-w-0 flex-1 text-[10px] leading-snug text-ink-500">
          最近选中或定位过的设备，最新在前
        </p>
        <button
          type="button"
          onClick={clearRecentDevices}
          disabled={rows.length === 0}
          aria-label="清空最近记录"
          title="清空「最近」记录（不改变拓扑，也不进撤销历史）"
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line-700 bg-surface-950 px-2 py-0.5 text-[10px] text-ink-300 transition hover:border-primary-600 hover:text-primary-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line-700 disabled:hover:text-ink-300"
        >
          <Icon node={uiIcon('clear')} size={10} className="shrink-0" />
          清空
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 ? (
          <p className="p-3 text-[11px] leading-relaxed text-ink-500">
            还没有最近记录。在画布上点选设备（或在「节点树」双击定位）后，会按最近顺序列在这里。
          </p>
        ) : (
          <ul aria-label="最近查看的设备" data-testid="recent-list" className="flex flex-col">
            {rows.map((device) => {
              const selected = selection.devices.includes(device.id);
              const kindText = device.subtype
                ? `${DEVICE_KIND_LABEL[device.kind]} · ${DEVICE_SUBTYPE_LABEL[device.subtype]}`
                : DEVICE_KIND_LABEL[device.kind];
              const ip = world.addresses.get(device.id)?.[0]?.ip;
              return (
                <li key={device.id} data-recent-device={device.id}>
                  <button
                    type="button"
                    onClick={() => focusDevice(device.id)}
                    aria-current={selected ? 'true' : undefined}
                    title={`${device.name}｜${kindText}${ip ? `｜${ip}` : ''}（点击选中并定位）`}
                    className={`flex w-full items-center gap-2 border-l-2 px-3 py-1.5 text-left transition ${
                      selected
                        ? 'border-warning-400 bg-warning-500/10'
                        : 'border-transparent hover:bg-surface-800/60'
                    }`}
                  >
                    <Icon
                      node={deviceIcon(device.kind, device.subtype)}
                      size={14}
                      className="shrink-0 text-primary-300"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-medium text-ink-200">
                        {device.name}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-ink-500">
                        <span className="truncate">{kindText}</span>
                        {ip && <span className="shrink-0 font-mono text-ink-400">{ip}</span>}
                      </span>
                    </span>
                    <span className="shrink-0 text-[9px] text-ink-600" aria-hidden="true">
                      定位
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
