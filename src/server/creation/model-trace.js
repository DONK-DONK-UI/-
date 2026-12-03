import { PersistentMap, transaction } from '../storage.js';
;
const traces = new PersistentMap('model-request-traces');
const TASK_ID = /^cr_[0-9a-f]{32}$/;
const HASH = /^[0-9a-f]{64}$/i;
function cleanString(value, max = 240) {
    return typeof value === 'string' && value.length > 0 ? value.slice(0, max) : undefined;
}
function cleanParameters(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return {};
    const raw = value;
    const result = {};
    if (Number.isSafeInteger(raw.max_tokens) && Number(raw.max_tokens) > 0)
        result.max_tokens = raw.max_tokens;
    if (raw.response_format && typeof raw.response_format === 'object'
        && raw.response_format.type === 'json_object') {
        result.response_format = { type: 'json_object' };
    }
    if (raw.thinking && typeof raw.thinking === 'object'
        && raw.thinking.type === 'disabled') {
        result.thinking = { type: 'disabled' };
    }
    return result;
}
function sanitizeEvent(taskId, value) {
    if (!TASK_ID.test(taskId) || !HASH.test(String(value.promptSha256 || ''))
        || !Number.isSafeInteger(value.promptCharacters) || Number(value.promptCharacters) < 0
        || !Number.isSafeInteger(value.attempt) || Number(value.attempt) < 1
        || (value.status !== 'SUCCEEDED' && value.status !== 'FAILED'))
        return undefined;
    const stage = value.stage;
    if (stage !== 'pipeline' && stage !== 'naming' && stage !== 'description' && stage !== 'other')
        return undefined;
    const event = {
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
    for (const key of ['completedAt', 'serviceHost', 'requestModel', 'responseModel', 'responseId', 'finishReason', 'inputDigest']) {
        const text = cleanString(value[key], key === 'responseId' ? 160 : 240);
        if (text)
            event[key] = text;
    }
    if (typeof value.errorCode === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(value.errorCode)) {
        event.errorCode = value.errorCode;
    }
    if (value.usage && typeof value.usage === 'object' && !Array.isArray(value.usage)) {
        const usage = value.usage;
        const safe = Object.fromEntries(['prompt_tokens', 'completion_tokens', 'total_tokens']
            .flatMap((key) => Number.isSafeInteger(usage[key]) && Number(usage[key]) >= 0
            ? [[key, Number(usage[key])]] : []));
        if (Object.keys(safe).length)
            event.usage = safe;
    }
    return event;
}
export function recordModelRequest(taskId, event) {
    const safe = sanitizeEvent(taskId, event);
    if (!safe)
        return;
    transaction(() => {
        const items = traces.get(taskId) || [];
        traces.set(taskId, [...items, safe].slice(-256));
    });
}
export function recordPipelineAttempts(taskId, trace) {
    if (trace.taskId !== taskId || !Array.isArray(trace.attempts))
        return;
    const attempts = trace.attempts;
    attempts.forEach((raw, index) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            return;
        const attempt = raw;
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
export function modelRequestsForTask(taskId) {
    return traces.get(taskId) || [];
}
