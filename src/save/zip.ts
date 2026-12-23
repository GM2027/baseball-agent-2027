/** 외부 라이브러리 없이 동작하는 최소 ZIP 읽기·쓰기 */
const MAX_FILES = 3000;
const MAX_TOTAL = 80 * 1024 * 1024;

export interface ZipFile { name: string; data: Uint8Array }

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(d: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of d) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function inflate(d: Uint8Array, limit: number): Promise<Uint8Array> {
  const reader = new Blob([d as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new Error('압축을 푼 크기가 너무 큽니다.'); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export async function readZip(buf: ArrayBuffer): Promise<ZipFile[]> {
  const v = new DataView(buf), u = new Uint8Array(buf);
  let end = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('ZIP 파일이 아니거나 손상됐습니다.');
  const count = v.getUint16(end + 10, true);
  if (count > MAX_FILES) throw new Error('ZIP 안의 파일이 너무 많습니다.');
  let at = v.getUint32(end + 16, true), total = 0;
  const out: ZipFile[] = [];
  try {
    for (let i = 0; i < count; i++) {
      if (v.getUint32(at, true) !== 0x02014b50) throw new Error('ZIP 목록이 손상됐습니다.');
      const flag = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true), crc = v.getUint32(at + 16, true), csize = v.getUint32(at + 20, true);
      const nlen = v.getUint16(at + 28, true), xlen = v.getUint16(at + 30, true), clen = v.getUint16(at + 32, true), local = v.getUint32(at + 42, true);
      const name = new TextDecoder().decode(u.subarray(at + 46, at + 46 + nlen)).replace(/\\/g, '/');
      at += 46 + nlen + xlen + clen;
      if (name.endsWith('/') || name.startsWith('__MACOSX/')) continue;
      if (flag & 1) throw new Error('암호가 걸린 ZIP은 사용할 수 없습니다.');
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const raw = u.subarray(from, from + csize);
      if (method !== 0 && method !== 8) throw new Error(`지원하지 않는 압축 방식입니다: ${name}`);
      const data = method === 0 ? raw.slice() : await inflate(raw, MAX_TOTAL - total);
      total += data.length;
      if (total > MAX_TOTAL) throw new Error('압축을 푼 크기가 너무 큽니다.');
      if (crc32(data) !== crc) throw new Error(`ZIP 안의 파일이 손상됐습니다: ${name}`);
      out.push({ name, data });
    }
  } catch (e) {
    if (e instanceof RangeError || e instanceof TypeError) throw new Error('ZIP 파일이 손상됐습니다.');
    throw e;
  }
  return out;
}

/** 무압축 ZIP 작성 */
export function writeZip(files: ZipFile[]): Uint8Array {
  const enc = new TextEncoder();
  const body: Uint8Array[] = [], dir: Uint8Array[] = [];
  let at = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data);
    const head = (central: boolean) => {
      const h = new Uint8Array((central ? 46 : 30) + name.length), v = new DataView(h.buffer);
      v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
      const o = central ? 2 : 0;
      if (central) v.setUint16(4, 20, true);
      v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x0800, true); v.setUint16(12 + o, 0x5421, true);
      v.setUint32(14 + o, crc, true); v.setUint32(18 + o, f.data.length, true); v.setUint32(22 + o, f.data.length, true); v.setUint16(26 + o, name.length, true);
      if (central) v.setUint32(42, at, true);
      h.set(name, central ? 46 : 30);
      return h;
    };
    dir.push(head(true));
    const l = head(false);
    body.push(l, f.data);
    at += l.length + f.data.length;
  }
  const dsize = dir.reduce((n, d) => n + d.length, 0);
  const end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, dsize, true); v.setUint32(16, at, true);
  const out = new Uint8Array(at + dsize + 22);
  let p = 0;
  for (const x of [...body, ...dir, end]) { out.set(x, p); p += x.length; }
  return out;
}
