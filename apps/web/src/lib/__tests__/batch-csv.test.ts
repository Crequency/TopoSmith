/**
 * 批量矩阵 CSV 导出单测（FR-21）
 *
 * CSV 是给工程师拿去做二次统计的：列顺序、布尔值、转义、确定性都必须钉住。
 */

import { describe, expect, it } from 'vitest';
import { mkStep, type BatchCell, type BatchMatrix, type ReasonCode } from '@toposmith/anvil';
import { BATCH_CSV_COLUMNS, batchMatrixToCsv } from '../batch-csv';

function cell(
  srcId: string,
  dstId: string,
  ok: boolean,
  reason: ReasonCode,
  detail = '',
): BatchCell {
  return {
    srcId,
    srcName: `源 ${srcId}`,
    dstId,
    dstName: `目标 ${dstId}`,
    dstIp: dstId === 'dev-no-ip' ? null : `192.168.1.${dstId.length}`,
    ok,
    reason,
    result: {
      kind: 'ping',
      ok,
      summary: ok ? '可达' : '不可达',
      steps: detail ? [mkStep(reason, 'error', detail)] : [],
      hops: [],
    },
  };
}

function matrix(cells: BatchCell[]): BatchMatrix {
  const failCount = cells.filter((item) => !item.ok).length;
  return {
    sources: [],
    targets: [],
    cells,
    okCount: cells.length - failCount,
    failCount,
    failuresByReason: [],
  };
}

describe('批量矩阵 CSV（FR-21）', () => {
  it('表头与列顺序固定', () => {
    const csv = batchMatrixToCsv(matrix([]));
    expect(csv).toBe('src 名称,src id,dst 名称,dst ip,ok,reason code,首错 detail\n');
    expect(BATCH_CSV_COLUMNS).toHaveLength(7);
  });

  it('通过的单元格：ok=true、reason code=OK、首错 detail 为空', () => {
    const csv = batchMatrixToCsv(matrix([cell('dev-a', 'dev-b', true, 'OK')]));
    const line = csv.split('\n')[1]!;
    expect(line).toBe('源 dev-a,dev-a,目标 dev-b,192.168.1.5,true,OK,');
  });

  it('失败的单元格：带上原因码与该对的首错 detail', () => {
    const csv = batchMatrixToCsv(
      matrix([
        cell(
          'dev-a',
          'dev-b',
          false,
          'VLAN_MISMATCH',
          '本端 VLAN 1，对端 VLAN 20，不在同一广播域。',
        ),
      ]),
    );
    const line = csv.split('\n')[1]!;
    expect(line).toContain(',false,VLAN_MISMATCH,');
    expect(line).toContain('本端 VLAN 1，对端 VLAN 20');
  });

  it('目标没有地址时 dst ip 留空', () => {
    const csv = batchMatrixToCsv(matrix([cell('dev-a', 'dev-no-ip', false, 'DST_INVALID')]));
    expect(csv.split('\n')[1]!.split(',')[3]).toBe('');
  });

  it('含逗号 / 引号 / 换行时正确转义，且两次导出逐字节相同', () => {
    const tricky = cell(
      'dev-a',
      'dev-b',
      false,
      'ARP_FAILED',
      '目标名带逗号, 带"引号"\n还带换行',
    );
    tricky.dstName = '设备, B';

    const csv = batchMatrixToCsv(matrix([tricky]));
    const line = csv.split('\n').slice(1).join('\n');
    expect(line).toContain('"设备, B"');
    expect(line).toContain('"目标名带逗号, 带""引号""');
    expect(batchMatrixToCsv(matrix([tricky]))).toBe(csv);
  });
});
