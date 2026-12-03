/**
 * 真实调香链路前端客户端。
 *
 * 注意：配方内容不经过这里 —— 接口只返回凭证。
 */

export interface FeelingGroup {
  label: string;
  high: string[];
  low: string[];
  intensity: number;
}

export interface Certificate {
  certificateId: string;
  displayCode: string;
  formulaFingerprint: string;
  architectureRef: string;
  inputType: string;
  inputText: string;
  feelingProfile: FeelingGroup[];
  structureSummary: Record<string, number>;
  dimensionCoverage: {
    target_count?: number;
    covered_count?: number;
    coverage_ratio?: number;
    uncovered_dimensions?: string[];
  };
  materialCount: number;
  issuedAt: string;
  status: string;
  disclosure: {
    formulaVisible: boolean;
    materialsVisible: boolean;
    percentagesVisible: boolean;
    statement: string;
  };
  boundary: {
    productionEligible: boolean;
    safetyStatus: string;
    supplierResolution: string;
    physicalValidation: string;
    architectureStatus: string;
  };
}

export interface IssuedAsset {
  certificate: Certificate;
  feeling: Record<string, string>;
  timings: Record<string, number | string>;
}

/** 24 维感觉，用于调试与二次调香。 */
export type FeelingVector = Record<string, string>;

interface RawResponse {
  ok: boolean;
  error?: string;
  certificate?: Certificate;
  feeling?: FeelingVector;
  timings?: Record<string, number | string>;
}

async function post(path: string, body: unknown): Promise<RawResponse> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('网络异常，请稍后重试');
  }
  let data: RawResponse;
  try {
    data = (await response.json()) as RawResponse;
  } catch {
    throw new Error(`服务返回异常（HTTP ${response.status}）`);
  }
  if (!response.ok || !data.ok) {
    throw new Error(data.error || `服务返回异常（HTTP ${response.status}）`);
  }
  return data;
}

/** 文字或图片 -> 气味凭证。 */
export async function issueCertificate(input: {
  text?: string;
  imageBase64?: string;
}): Promise<IssuedAsset> {
  const body: Record<string, unknown> = {};
  if (input.text) body.text = input.text;
  if (input.imageBase64) body.image_base64 = input.imageBase64;
  const data = await post('/api/engine/formula', body);
  if (!data.certificate) throw new Error('凭证签发失败');
  return {
    certificate: data.certificate,
    feeling: data.feeling ?? {},
    timings: data.timings ?? {},
  };
}

/** 按凭证编号取回已签发的凭证（服务端已落库，刷新后仍可取回）。 */
export async function fetchCertificate(input: {
  text?: string;
  certificateId?: string;
}): Promise<IssuedAsset> {
  if (input.certificateId) {
    try {
      const response = await fetch(
        `/api/engine/certificate/${encodeURIComponent(input.certificateId)}`,
        { cache: 'no-store' },
      );
      if (response.ok) {
        const data = (await response.json()) as { certificate: Certificate };
        return { certificate: data.certificate, feeling: {}, timings: {} };
      }
    } catch {
      /* 落库缺失时退回按描述重新签发 */
    }
  }
  if (!input.text) throw new Error('凭证不存在，且缺少原始描述，无法重新签发');
  return issueCertificate({ text: input.text });
}

/** 仅解译：文字或图片 -> 24 维感觉。 */
export async function interpret(input: {
  text?: string;
  imageBase64?: string;
}): Promise<{ feeling: FeelingVector; inputType: string }> {
  const body: Record<string, unknown> = {};
  if (input.text) body.text = input.text;
  if (input.imageBase64) body.image_base64 = input.imageBase64;
  const data = await post('/api/engine/interpret', body) as RawResponse & {
    input_type?: string;
  };
  return { feeling: data.feeling ?? {}, inputType: data.input_type ?? 'TEXT' };
}

/** 把本地文件读成 base64（去掉 data URL 前缀）。 */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.includes(',') ? result.split(',', 2)[1] : result);
    };
    reader.readAsDataURL(file);
  });
}

/** 凭证暂存到 sessionStorage，便于结果页/凭证页之间跳转。 */
export function stashAsset(asset: IssuedAsset): void {
  try {
    sessionStorage.setItem(`sunshine.asset.${asset.certificate.certificateId}`, JSON.stringify(asset));
  } catch {
    /* 存储不可用时忽略，凭证页可退回按描述重新签发 */
  }
}
