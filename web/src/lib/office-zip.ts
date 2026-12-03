export const MAX_OFFICE_BYTES = 8 * 1024 * 1024;
const MAX_ENTRY_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 2 * MAX_ENTRY_BYTES;
const MAX_ENTRIES = 512;
const decoder = new TextDecoder('utf-8', { fatal: true });

const crcTable = Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

async function inflate(raw: Uint8Array<ArrayBuffer>, expected: number): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === 'undefined') throw new Error('浏览器不支持安全解压');
  const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.byteLength;
      if (length > MAX_ENTRY_BYTES || length > expected) throw new Error('文档解压后体积超限');
      chunks.push(next.value);
    }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  if (length !== expected) throw new Error('文档解压长度不一致');
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
  return result;
}

/** Only extract exact OOXML paths, with bounds checked before every header read. */
export async function readOfficeZip(buffer: ArrayBuffer, wanted: string[]): Promise<Map<string, string>> {
  if (buffer.byteLength < 22 || buffer.byteLength > MAX_OFFICE_BYTES) throw new Error('文档格式无效或超过 8MB 解析上限');
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  let end = -1;
  for (let at = buffer.byteLength - 22; at >= Math.max(0, buffer.byteLength - 65557); at -= 1) {
    if (view.getUint32(at, true) === 0x06054b50 && at + 22 + view.getUint16(at + 20, true) === buffer.byteLength) { end = at; break; }
  }
  if (end < 0) throw new Error('找不到文档目录');
  const count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true), start = view.getUint32(end + 16, true);
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true)
    || view.getUint16(end + 8, true) !== count || count > MAX_ENTRIES
    || start + size !== end) throw new Error('不支持多卷、超大或损坏的文档目录');
  const result = new Map<string, string>();
  let at = start, total = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) throw new Error('文档目录损坏');
    const flags = view.getUint16(at + 8, true), method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true), compressed = view.getUint32(at + 20, true), expanded = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true), extraLength = view.getUint16(at + 30, true), commentLength = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true), next = at + 46 + nameLength + extraLength + commentLength;
    if (next > end || nameLength > 4096 || view.getUint16(at + 34, true)) throw new Error('文档条目损坏');
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (wanted.includes(name)) {
      if (result.has(name) || flags & 1 || ![0, 8].includes(method)) throw new Error('文档重复、加密或压缩格式不受支持');
      if (expanded > MAX_ENTRY_BYTES || expanded > Math.max(4096, compressed * 200)
        || total + expanded > MAX_TOTAL_BYTES) throw new Error('文档解压体积或压缩比超限');
      if (local + 30 > start || view.getUint32(local, true) !== 0x04034b50
        || view.getUint16(local + 8, true) !== method || view.getUint16(local + 6, true) !== flags) throw new Error('文档本地头损坏');
      const localNameLength = view.getUint16(local + 26, true), localExtraLength = view.getUint16(local + 28, true);
      const data = local + 30 + localNameLength + localExtraLength;
      if (data + compressed > start || decoder.decode(bytes.subarray(local + 30, local + 30 + localNameLength)) !== name) throw new Error('文档数据越界');
      const raw = bytes.subarray(data, data + compressed);
      const content = method === 0 ? raw : await inflate(raw, expanded);
      if (content.byteLength !== expanded || crc32(content) !== crc) throw new Error('文档校验失败');
      const xml = decoder.decode(content);
      if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('不支持含外部实体声明的文档');
      result.set(name, xml);
      total += content.byteLength;
    }
    at = next;
  }
  if (at !== end) throw new Error('文档目录长度不一致');
  return result;
}

function xmlToText(xml: string, block: string): string {
  return xml.replace(new RegExp(`</${block}>`, 'g'), '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&').replace(/[ \t\u00a0]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
}

export async function extractOfficeBuffer(buffer: ArrayBuffer, ext: string): Promise<string> {
  const files = await readOfficeZip(buffer, ext === 'docx'
    ? ['word/document.xml'] : ['xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml']);
  if (ext === 'docx') return xmlToText(files.get('word/document.xml') || '', 'w:p').slice(0, 8000);
  const shared = files.get('xl/sharedStrings.xml');
  if (shared) {
    const parts = shared.match(/<si[\s\S]*?<\/si>/g) || [];
    const text = parts.map((part) => (part.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map((tag) => xmlToText(tag, 't')).join('')).filter(Boolean).join('、');
    if (text) return text.slice(0, 8000);
  }
  return xmlToText(files.get('xl/worksheets/sheet1.xml') || '', 'row').slice(0, 8000);
}
