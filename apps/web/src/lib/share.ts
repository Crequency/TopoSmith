/**
 * 场景分享链接（FR-24）
 *
 * 把整个 Scenario 压缩后放进 URL 的 hash：`#s=v1.<base64url>`。
 *  · 纯前端：不经过任何服务器，满足 NFR-04（零后端）；
 *  · 用浏览器原生 CompressionStream('gzip')：不引入压缩依赖；
 *  · base64url（RFC 4648 §5，无填充）：URL 安全，不用再转义；
 *  · 解码后仍然走 parseScenarioJson —— 链接是可被篡改的输入，必须与导入文件同等校验。
 *
 * 为什么是 hash 而不是 query：hash 不会发到服务器，也不会进访问日志；
 * GitHub Pages 这类静态托管对任意 query 都返回入口，hash 更符合"客户端私有数据"的语义。
 */

import type { Scenario } from '@toposmith/schema';
import { parseScenarioJson } from '@toposmith/schema';

/** hash 前缀；带 v1 便于以后换压缩格式时仍然能识别旧链接 */
export const SHARE_PREFIX = '#s=v1.';

/**
 * 链接长度上限（编码后的字符数）。
 *
 * 32 KB 是保守值：Chromium / Firefox 的地址栏与复制粘贴都能承受，
 * 微信 / 飞书等 IM 也不会截断；810 台 IDC 场景压缩后远超这个值（约 1 MB 存档），
 * 因此大场景应走"导出 JSON"，而不是分享链接。
 */
export const MAX_SHARE_CHARS = 32 * 1024;

export type ShareEncodeResult =
  | { ok: true; hash: string; chars: number }
  | { ok: false; error: string };

export type ShareDecodeResult =
  | { ok: true; scenario: Scenario }
  | { ok: false; error: string };

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function gzip(text: string): Promise<Uint8Array> {
  const input = new TextEncoder().encode(text);
  // TS 的 BlobPart 与 Uint8Array<ArrayBufferLike> 在 strict 下不兼容，这里显式收窄
  const stream = new Blob([input as unknown as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as unknown as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** 把场景编码成可拼到 URL 末尾的 hash；超长 / 环境不支持时返回可读错误 */
export async function encodeScenarioHash(scenario: Scenario): Promise<ShareEncodeResult> {
  if (typeof CompressionStream === 'undefined') {
    return { ok: false, error: '当前浏览器不支持 CompressionStream，无法生成分享链接。请改用导出 JSON。' };
  }
  try {
    const compressed = await gzip(JSON.stringify(scenario));
    const hash = SHARE_PREFIX + bytesToBase64Url(compressed);
    if (hash.length > MAX_SHARE_CHARS) {
      return {
        ok: false,
        error:
          '场景太大（' +
          Math.round(hash.length / 1024) +
          ' KB，上限 ' +
          Math.round(MAX_SHARE_CHARS / 1024) +
          ' KB），不适合放进链接。请改用「导出」保存 JSON 文件。',
      };
    }
    return { ok: true, hash, chars: hash.length };
  } catch (error) {
    return { ok: false, error: '生成分享链接失败：' + String(error) };
  }
}

/**
 * 从 location.hash 解出场景。
 *
 * 只接受以 SHARE_PREFIX 开头的 hash；其余 hash（如页内锚点）原样忽略。
 * 解码出的文本仍交给 parseScenarioJson 校验 —— 链接和文件一样是不可信输入。
 */
export async function decodeScenarioHash(hash: string): Promise<ShareDecodeResult> {
  if (!hash.startsWith(SHARE_PREFIX)) {
    return { ok: false, error: '不是 TopoSmith 分享链接（缺少 ' + SHARE_PREFIX + ' 前缀）。' };
  }
  if (typeof DecompressionStream === 'undefined') {
    return { ok: false, error: '当前浏览器不支持 DecompressionStream，无法打开分享链接。' };
  }
  try {
    const bytes = base64UrlToBytes(hash.slice(SHARE_PREFIX.length));
    const text = await gunzip(bytes);
    const parsed = parseScenarioJson(text);
    if (!parsed.ok) return { ok: false, error: '链接里的场景校验失败：\n' + parsed.errors.join('\n') };
    return { ok: true, scenario: parsed.scenario };
  } catch (error) {
    return { ok: false, error: '解析分享链接失败（链接可能被截断或损坏）：' + String(error) };
  }
}
