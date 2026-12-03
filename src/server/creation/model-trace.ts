import { PersistentMap, transaction } from '../storage.js';

export interface ModelRequestEvent {
  taskId: string;
  stage: 'pipeline' | 'naming' | 'description' | 'other';
  attemptedAt: string;
  completedAt?: string;
  attempt: number;
  status: 'SUCCEEDED' | 'FAILED';
  serviceHost?: string;
  requestModel?: string;
  responseModel?: string;
  responseId?: string;
  finishReason?: string;
  promptSha256: string;
  promptCharacters: number;
  inputDigest?: string;
  requestParameters: Record<string, unknown>;
  timeoutSeconds: number;
  errorCode?: string;
  usage?: Record<string, number>;
};

const traces = new PersistentMap<ModelRequestEvent[]>('model-request-traces');
const TASK_ID = /^cr_[0-9a-f]{32}$/;
const HASH = /^[0-9a-f]{64}$/i;

function cleanString(value: unknown, max = 240): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, max) : undefined;
}

function cleanParameters(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  if (Number.isSafeInteger(raw.max_tokens) && Number(raw.max_tokens) > 0) result.max_tokens = raw.max_tokens;
  if (raw.response_format && typeof raw.response_format === 'object'
    && (raw.response_format as Record<string, unknown>).type === 'json_object') {
    result.response_format = { type: 'json_object' };
  }
  if (raw.thinking && typeof raw.thinking === 'object'
    && (raw.thinking as Record<string, unknown>).type === 'disabled') {
    result.thinking = { type: 'disabled' };
  }
  return result;
}

function sanitizeEvent(taskId: string, value: Record<string, unknown>): ModelRequestEvent | undefined {
  if (!TASK_ID.test(taskId) || !HASH.test(String(value.promptSha256 || ''))
    || !Number.isSafeInteger(value.promptCharacters) || Number(value.promptCharacters) < 0
    || !Number.isSafeInteger(value.attempt) || Number(value.attempt) < 1
    || (value.status !== 'SUCCEEDED' && value.status !== 'FAILED')) return undefined;
  const stage = value.stage;
  if (stage !== 'pipeline' && stage !== 'naming' && stage !== 'description' && stage !== 'other') return undefined;
  const event: ModelRequestEvent = {
    taskId,
    stage,
    attemptedAt: cleanString(value.attemptedAt, 40) || new Date().toISOString(),
    attempt: Number(value.attempt),
    status: value.status,
    promptSha256: String(value.promptSha256).toLowerCase(),
    promptCharacters: Number(value.promptCharacters),
    requestParameters: cleanParameters(value.requestParameters),
    timeoutSeconds: Number.isSafeInteger(value.timeoutSeconds) && Number(value.timeoutSeconds) > 0
      ? Number(value.timeoutSeconds) : 180,
  };
  for (const key of ['completedAt', 'serviceHost', 'requestModel', 'responseModel', 'responseId', 'finishReason', 'inputDigest'] as const) {
    const text = cleanString(value[key], key === 'responseId' ? 160 : 240);
    if (text) (event as unknown as Record<string, unknown>)[key] = text;
  }
  if (typeof value.errorCode === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(value.errorCode)) {
    event.errorCode = value.errorCode;
  }
  if (value.usage && typeof value.usage === 'object' && !Array.isArray(value.usage)) {
    const usage = value.usage as Record<string, unknown>;
    const safe = Object.fromEntries(['prompt_tokens', 'completion_tokens', 'total_tokens']
      .flatMap((key) => Number.isSafeInteger(usage[key]) && Number(usage[key]) >= 0
        ? [[key, Number(usage[key])]] : []));
    if (Object.keys(safe).length) event.usage = safe;
  }
  return event;
}

export function recordModelRequest(taskId: string, event: Record<string, unknown>): void {
  const safe = sanitizeEvent(taskId, event);
  if (!safe) return;
  transaction(() => {
    const items = traces.get(taskId) || [];
    traces.set(taskId, [...items, safe].slice(-256));
  });
}

export function recordPipelineAttempts(taskId: string, trace: Record<string, unknown>): void {
  if (trace.taskId !== taskId || !Array.isArray(trace.attempts)) return;
  const attempts = trace.attempts;
  attempts.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const attempt = raw as Record<string, unknown>;
    recordModelRequest(taskId, {
      taskId,
      stage: 'pipeline',
      attemptedAt: attempt.attemptedAt,
      completedAt: attempt.completedAt,
      attempt: index + 1,
      status: attempt.status,
      serviceHost: attempt.serviceHost,
      requestModel: attempt.requestModel,
      responseModel: attempt.responseModel,
      responseId: attempt.responseId,
      finishReason: attempt.finishReason,
      promptSha256: trace.promptSha256,
      promptCharacters: trace.promptCharacters,
      inputDigest: trace.inputDigest,
      requestParameters: attempt.requestParameters,
      timeoutSeconds: attempt.transportTimeoutSeconds,
      errorCode: attempt.errorCode,
      usage: attempt.usage,
    });
  });
}

export function modelRequestsForTask(taskId: string): ModelRequestEvent[] {
  return traces.get(taskId) || [];
}
