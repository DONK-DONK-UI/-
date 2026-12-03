/**
 * 附件处理 —— 图片、Word、Excel、txt、md，以及任意其它文件。
 *
 * 名额（客户指定）
 * ----------------
 *   图片  最多 9 张
 *   其它  最多 5 个，**不限格式**（客户原话「5 个其他任意附件」）
 * 两类分开算，互不占名额：传满 9 张图之后，仍然能再传 5 个文档。
 *
 * 单文件上限 50MB（客户指定）。
 *
 * 两端都要拦：这里给用户即时反馈，服务端再校验一次
 * （前端拦截只是体验，不是安全边界）。
 *
 * 为什么图片要先在浏览器里压缩
 * ----------------------------
 * 两个硬约束：
 *   1. base64 会把体积放大约 33% —— 50MB 的图变成 67MB 的请求体，
 *      服务端解析时内存尖峰很大，nginx 默认也会直接拒绝。
 *   2. 模型收不了这么大的图。视觉接口普遍只接受几 MB，
 *      50MB 原图送过去必然失败。
 * 所以：**上传限制按 50MB 给**（原图可以选），
 * 但真正发给模型的是压到长边 1600px 的 JPEG（通常 <1MB）。
 * 对这个产品够用 —— 从图里取的是色调与氛围，不是细节。
 */

import { readOfficeText } from './office-text';

/** 图片名额。 */
export const MAX_IMAGES = 9;
/** 图片之外的附件名额（不限格式）。 */
export const MAX_OTHERS = 5;
/** 合计上限，给服务端做一次总闸。 */
export const MAX_ATTACHMENTS = MAX_IMAGES + MAX_OTHERS;

/** 单文件上限：50MB。 */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;

/** 图片送给模型前压到长边这个尺寸。 */
const IMAGE_MAX_EDGE = 1600;
/** 压缩后的 JPEG 质量。 */
const IMAGE_QUALITY = 0.82;
/** 文本类只读前这么多字节 —— 50MB 的 txt 整读会让浏览器卡死。 */
const TEXT_READ_BYTES = 200 * 1024;
/** 附给模型的文本上限。 */
const TEXT_SEND_CHARS = 8000;

export type AttachmentKind = 'image' | 'sheet' | 'doc' | 'text' | 'other';

/** 图片扩展名。 */
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'bmp', 'avif', 'tiff', 'tif'];

/**
 * 会读正文的文本类。
 *
 * 只有这些会被读成纯文本；docx / xlsx 走另外的 ZIP 解析（见下面），
 * PDF 和压缩包这类读不了内容，只带文件名。
 * 想让模型读到内容，可以把要点贴在文字里、或者另存一份 txt/md 一起传。
 */
const TEXT_EXT = ['txt', 'md', 'markdown', 'csv', 'json', 'log', 'yml', 'yaml', 'xml', 'ini'];

/** 浏览器文件选择框用的 accept（图片口）。 */
export const IMAGE_ACCEPT = 'image/*';

export interface Attachment {
  id: string;
  name: string;
  size: number;
  ext: string;
  kind: AttachmentKind;
  /** 图片压好后的 base64（不含 data URL 前缀）。 */
  base64?: string;
  /** 压缩后的实际大小，用于给用户看「已压缩」。 */
  sentSize?: number;
  /** 文本类附上正文（前若干字符）。 */
  textContent?: string;
  readWarning?: string;
}

export function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

export function kindOf(ext: string): AttachmentKind {
  if (IMAGE_EXT.includes(ext)) return 'image';
  if (['xlsx', 'xls', 'csv'].includes(ext)) return 'sheet';
  if (['docx', 'doc', 'rtf', 'pages'].includes(ext)) return 'doc';
  if (TEXT_EXT.includes(ext)) return 'text';
  return 'other';
}

export function isImageExt(ext: string): boolean {
  return IMAGE_EXT.includes(ext);
}

/** 每一类还剩多少名额。 */
export function remaining(list: Attachment[]) {
  const images = list.filter((a) => a.kind === 'image').length;
  const others = list.length - images;
  return {
    images: Math.max(0, MAX_IMAGES - images),
    others: Math.max(0, MAX_OTHERS - others),
    usedImages: images,
    usedOthers: others,
  };
}

export interface AddResult {
  ok: boolean;
  /** 被拒的文件与原因，用于逐条提示。 */
  rejected?: Array<{ name: string; reason: string }>;
  added?: Attachment[];
  warnings?: Array<{ name: string; reason: string }>;
}

/**
 * 把图片压到长边 IMAGE_MAX_EDGE 并转成 JPEG。
 *
 * 用 createImageBitmap + canvas，都是浏览器内置的，不需要额外依赖。
 * HEIC 这类浏览器解不了的格式会返回 null，由调用方降级处理（只留文件名）。
 */
async function compressImage(file: File): Promise<{ base64: string; bytes: number } | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null; // 浏览器解不了（例如某些 HEIC）
  }

  const { width, height } = bitmap;
  const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) { bitmap.close(); return null; }

  // 白底：JPEG 不支持透明，直接画上去透明区会变黑
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const dataUrl = canvas.toDataURL('image/jpeg', IMAGE_QUALITY);
  const base64 = dataUrl.includes(',') ? dataUrl.split(',', 2)[1] : dataUrl;
  // base64 长度 × 3/4 ≈ 原始字节数
  const bytes = Math.round(base64.length * 0.75);
  return { base64, bytes };
}

/** 只读文件开头一段，避免大文件把内存吃满。 */
function readTextHead(file: File): Promise<string> {
  return new Promise((resolve) => {
    const head = file.slice(0, TEXT_READ_BYTES);
    const reader = new FileReader();
    reader.onerror = () => resolve('');
    reader.onload = () => resolve(String(reader.result ?? '').slice(0, TEXT_SEND_CHARS));
    reader.readAsText(head);
  });
}


/**
 * 处理选中的文件。
 *
 * 名额按类型分别算：图片 9 张、其它 5 个。
 * 逐个校验，不合格的单独拒绝并说明原因，其余照常加入 ——
 * 不做「一个不合格就全拒」，那样用户体验很差。
 */
export async function addFiles(
  existing: Attachment[],
  files: File[],
): Promise<AddResult> {
  const rejected: Array<{ name: string; reason: string }> = [];
  const added: Attachment[] = [];
  const warnings: Array<{ name: string; reason: string }> = [];

  // 先把已有的名额占住，再随添加递减
  let imagesLeft = remaining(existing).images;
  let othersLeft = remaining(existing).others;

  for (const file of files) {
    const ext = extOf(file.name);
    const kind = kindOf(ext);
    const isImage = kind === 'image';

    if (isImage) {
      if (imagesLeft <= 0) {
        rejected.push({ name: file.name, reason: `图片最多 ${MAX_IMAGES} 张` });
        continue;
      }
    } else if (othersLeft <= 0) {
      rejected.push({ name: file.name, reason: `图片之外最多 ${MAX_OTHERS} 个附件` });
      continue;
    }

    const limit = isImage ? MAX_IMAGE_BYTES : MAX_FILE_BYTES;
    if (file.size > limit) {
      rejected.push({
        name: file.name,
        reason: `超过 ${Math.round(limit / 1024 / 1024)}MB`,
      });
      continue;
    }

    const item: Attachment = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      size: file.size,
      ext,
      kind,
    };

    try {
      if (isImage) {
        const out = await compressImage(file);
        if (out) {
          item.base64 = out.base64;
          item.sentSize = out.bytes;
        }
        // 压不了也保留这一条（只带文件名），不要因为一张 HEIC 就让用户白选
      } else if (kind === 'text') {
        item.textContent = await readTextHead(file);
      } else if (ext === 'docx' || ext === 'xlsx') {
        // Word / Excel 也把正文抠出来 —— 只带文件名的话这个入口没意义
        const result = await readOfficeText(file, ext);
        if (result.text) item.textContent = result.text;
        if (result.warning) {
          item.readWarning = `${result.warning}；未读取正文，仅记录文件名。可另存为 txt 或粘贴要点。`;
          warnings.push({ name: file.name, reason: item.readWarning });
        }
      }
    } catch {
      rejected.push({ name: file.name, reason: '读取失败' });
      continue;
    }

    if (isImage) imagesLeft -= 1;
    else othersLeft -= 1;
    added.push(item);
  }

  return { ok: added.length > 0, added, rejected, warnings };
}

/** 人类可读的大小。 */
export function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 按扩展名给个颜色，列表里好区分。 */
export function kindLabel(kind: AttachmentKind): string {
  return {
    image: '图片', sheet: '表格', doc: '文档', text: '文本', other: '文件',
  }[kind];
}

/** 给服务端的载荷：图片带压缩后的 base64，文本带正文，其余只带名字。 */
export function toPayload(list: Attachment[]) {
  return list.map((a) => ({
    name: a.name,
    kind: a.kind,
    size: a.size,
    ...(a.base64 ? { base64: a.base64 } : {}),
    ...(a.textContent ? { text: a.textContent } : {}),
  }));
}

/*
  这里以前还有一个 attachmentsSummary()，把「附件：名字 + 正文」拼进 text。
  删掉了：服务端的 prepareInput 本来就会用 attachments 数组拼同样一段，
  两边都拼的结果是提交文本里整段出现两遍 —— 既浪费 prompt 预算，
  又会让模型误以为用户强调过两次。摘要只在服务端拼一份。
*/
