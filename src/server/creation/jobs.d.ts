import { PersistentMap } from '../storage.js';
import type { FormulaAssessment } from '../formula-assessment.js';
export type CreationStage = 'RECEIVED' | 'UNDERSTANDING' | 'FORMULATING' | 'SAVING' | 'READY' | 'FAILED' | 'INTERRUPTED';
export interface CreationJob {
    id: string;
    userId: string;
    inputDigest: string;
    idempotencyKey?: string;
    status: CreationStage;
    createdAt: string;
    updatedAt: string;
    orderId?: string;
    errorCode?: string;
    attempts: number;
    leaseUntil?: number;
    leaseToken?: string;
    response?: Record<string, unknown>;
    formulaAssessment?: FormulaAssessment;
    /** 未匹配时给用户看的最近预制香（仅公开字段，供许愿弹窗使用）。 */
    nearestPreset?: {
        preset_id?: string;
        name?: string;
        starting_price_text?: string;
    };
}
export declare const jobs: PersistentMap<CreationJob>;
export declare function getOriginal(jobId: string, sourceId: string): {
    base64: string;
    sha256: string;
    size: number;
    uploadedAt: string;
} | undefined;
export declare function storeOriginal(jobId: string, userId: string, sourceId: string, bytes: Buffer): {
    sha256: string;
    size: number;
    uploadedAt: string;
};
export declare function submitCreation(userId: string, inputDigest: string, input: Record<string, any>, idempotencyKey: string): CreationJob;
export declare function claimCreation(): CreationJob | undefined;
export declare function updateClaim(job: CreationJob, patch: Partial<CreationJob>): CreationJob;
export declare function renewClaim(job: CreationJob): void;
export declare function getPrivateInput(jobId: string): Record<string, any> | undefined;
export declare function getCreationJob(id: string, userId: string): CreationJob | undefined;
export declare function creationJobAccess(id: string, userId: string): 'OWNER' | 'FORBIDDEN' | 'NOT_FOUND';
export declare function deletePrivateInput(id: string, userId: string): boolean;
export declare function purgeExpiredInputs(): number;
