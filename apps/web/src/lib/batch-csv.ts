/**
 * 批量可达性矩阵 → CSV（FR-21 导出）
 *
 * 纯函数，不碰 DOM：UI 只负责把返回值包成 Blob 触发下载。
 * 列固定为：src 名称、src id、dst 名称、dst ip、ok、reason code、首错 detail。
 * `ok` 写 `true` / `false`（机器可读），失败的具体语义看 reason code 与首错 detail。
 */

import type { BatchMatrix } from '@toposmith/anvil';

export const BATCH_CSV_COLUMNS = [
  'src 名称',
  'src id',
  'dst 名称',
  'dst ip',
  'ok',
  'reason code',
  '首错 detail',
] as const;

/** RFC 4180 风格的字段转义：含逗号 / 引号 / 换行时加引号，内部引号翻倍 */
function escapeCsv(value: string): string {
  if (!/[",\r\n]/.test(value)) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * 生成 CSV 文本（行尾 \n，末尾带一个换行）。
 *
 * 顺序完全跟随矩阵（已按设备 id 字典序），因此同一份矩阵两次导出逐字节相同。
 */
export function batchMatrixToCsv(matrix: BatchMatrix): string {
  const lines: string[] = [BATCH_CSV_COLUMNS.join(',')];

  for (const cell of matrix.cells) {
    const firstError = cell.result.steps.find((step) => step.level === 'error');
    lines.push(
      [
        cell.srcName,
        cell.srcId,
        cell.dstName,
        cell.dstIp ?? '',
        cell.ok ? 'true' : 'false',
        cell.reason,
        firstError?.detail ?? '',
      ]
        .map(escapeCsv)
        .join(','),
    );
  }

  return `${lines.join('\n')}\n`;
}
