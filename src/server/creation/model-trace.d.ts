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
}
export declare function recordModelRequest(taskId: string, event: Record<string, unknown>): void;
export declare function recordPipelineAttempts(taskId: string, trace: Record<string, unknown>): void;
export declare function modelRequestsForTask(taskId: string): ModelRequestEvent[];
