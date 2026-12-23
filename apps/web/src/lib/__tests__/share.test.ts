import { describe, expect, it } from 'vitest';
import type { Scenario } from '@toposmith/schema';
import { SHARE_PREFIX, decodeScenarioHash, encodeScenarioHash } from '../share';

function scenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    schemaVersion: 1,
    id: 'share-test',
    name: '分享测试场景',
    devices: [],
    cables: [],
    updatedAt: '2026-11-30T00:00:00.000Z',
    ...overrides,
  };
}

describe('encodeScenarioHash / decodeScenarioHash', () => {
  it('往返后场景逐字段一致', async () => {
    const source = scenario();
    const encoded = await encodeScenarioHash(source);
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;
    expect(encoded.hash.startsWith(SHARE_PREFIX)).toBe(true);
    const decoded = await decodeScenarioHash(encoded.hash);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.scenario).toEqual(source);
  });

  it('同一场景两次编码得到同一 hash（确定性）', async () => {
    const source = scenario();
    const a = await encodeScenarioHash(source);
    const b = await encodeScenarioHash(source);
    expect(a).toEqual(b);
  });

  it('hash 只含 base64url 字符，不出现 + / =', async () => {
    const encoded = await encodeScenarioHash(scenario({ name: '包含中文与符号：NAT / DHCP · VLAN' }));
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;
    const payload = encoded.hash.slice(SHARE_PREFIX.length);
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('超大场景拒绝生成链接并给出可读错误', async () => {
    // 用密码学随机串：重复字符会被 gzip 压到几十字节，测不到长度上限
    // （getRandomValues 单次上限 65536 字节，分四段取）
    let noise = '';
    for (let round = 0; round < 4; round += 1) {
      const random = crypto.getRandomValues(new Uint8Array(50_000));
      for (const byte of random) noise += String.fromCharCode(32 + (byte % 95));
    }
    const encoded = await encodeScenarioHash(scenario({ description: noise }));
    expect(encoded.ok).toBe(false);
    if (encoded.ok) return;
    expect(encoded.error).toContain('导出');
  });

  it('非分享 hash 返回可读错误而不是抛异常', async () => {
    const decoded = await decodeScenarioHash('#top');
    expect(decoded.ok).toBe(false);
    if (decoded.ok) return;
    expect(decoded.error).toContain(SHARE_PREFIX);
  });

  it('损坏的 payload 返回可读错误', async () => {
    const decoded = await decodeScenarioHash(SHARE_PREFIX + 'not-a-gzip-payload');
    expect(decoded.ok).toBe(false);
  });

  it('链接里是非场景 JSON 时报校验错误（不可信输入）', async () => {
    // 手工构造：压缩任意 JSON，再按分享格式拼出来
    const stream = new Blob(['{"schemaVersion":999}']).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    const payload = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const decoded = await decodeScenarioHash(SHARE_PREFIX + payload);
    expect(decoded.ok).toBe(false);
    if (decoded.ok) return;
    expect(decoded.error).toContain('校验失败');
  });
});
