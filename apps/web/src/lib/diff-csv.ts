/**
 * 场景对比结果 → CSV（FR-89）
 *
 * 两张表拼成一个 CSV（用一段 `# 差异` / `# 可达性影响` 注释行分隔），
 * 因为用户拿到手第一件事是扔进表格软件里排序筛。纯函数，不碰 DOM。
 */

import type { ScenarioDiff, ReachabilityImpact } from '@toposmith/anvil';

/** RFC 4180：含逗号 / 引号 / 换行的字段加引号，内部引号翻倍 */
function cell(value: string | number | boolean): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function row(values: (string | number | boolean)[]): string {
  return values.map(cell).join(',');
}

export function diffToCsv(diff: ScenarioDiff, impact: ReachabilityImpact): string {
  const lines: string[] = [];

  lines.push('# 结构差异');
  lines.push(row(['kind', 'entity', 'id', 'name', 'fields']));
  for (const device of diff.devices) {
    lines.push(
      row([device.kind, 'device', device.id, device.name, device.fields.join(' / ')]),
    );
  }
  for (const cable of diff.cables) {
    lines.push(row([cable.kind, 'cable', cable.id, '', cable.fields.join(' / ')]));
  }

  lines.push('');
  lines.push('# 可达性影响');
  lines.push(row(['src', 'src id', 'dst', 'dst id', 'before', 'after', 'transition', 'before reason', 'after reason']));
  for (const pair of impact.pairs) {
    lines.push(
      row([
        pair.srcName,
        pair.srcId,
        pair.dstName,
        pair.dstId,
        pair.before,
        pair.after,
        pair.transition,
        pair.beforeReason,
        pair.afterReason,
      ]),
    );
  }

  return lines.join('\n') + '\n';
}
