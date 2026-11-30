import { describe, expect, it } from 'vitest';
import type { ReachabilityImpact, ScenarioDiff } from '@toposmith/anvil';
import { diffToCsv } from '../diff-csv';

const emptyDiff: ScenarioDiff = {
  devices: [],
  cables: [],
  counts: {
    devicesAdded: 0,
    devicesRemoved: 0,
    devicesChanged: 0,
    cablesAdded: 0,
    cablesRemoved: 0,
    cablesChanged: 0,
  },
};

const emptyImpact: ReachabilityImpact = {
  pairs: [],
  counts: { broken: 0, restored: 0, stillOk: 0, stillFail: 0, reasonChanged: 0 },
};

describe('diffToCsv', () => {
  it('两段表头都在，且以换行结尾', () => {
    const csv = diffToCsv(emptyDiff, emptyImpact);
    expect(csv).toContain('# 结构差异');
    expect(csv).toContain('# 可达性影响');
    expect(csv.endsWith('\n')).toBe(true);
  });

  it('设备差异逐行输出，字段用 / 连接', () => {
    const csv = diffToCsv(
      {
        ...emptyDiff,
        devices: [{ id: 'sw', name: '交换机', kind: 'changed', fields: ['ports', 'l3'] }],
      },
      emptyImpact,
    );
    expect(csv).toContain('changed,device,sw,交换机,ports / l3');
  });

  it('可达性影响包含前后原因码', () => {
    const csv = diffToCsv(emptyDiff, {
      ...emptyImpact,
      pairs: [
        {
          srcId: 'pc1',
          srcName: '主机 1',
          dstId: 'pc2',
          dstName: '主机 2',
          before: true,
          after: false,
          transition: 'broken',
          beforeReason: 'OK',
          afterReason: 'ARP_FAILED',
          reasonChanged: false,
        },
      ],
    });
    expect(csv).toContain('主机 1,pc1,主机 2,pc2,true,false,broken,OK,ARP_FAILED');
  });

  it('含逗号 / 引号的名称按 RFC 4180 转义', () => {
    const csv = diffToCsv(
      {
        ...emptyDiff,
        devices: [{ id: 'a', name: '交换机, "核心"', kind: 'added', fields: [] }],
      },
      emptyImpact,
    );
    expect(csv).toContain('"交换机, ""核心"""');
  });
});
