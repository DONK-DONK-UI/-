import { type FormulaAssessment } from './formula-assessment.js';
interface Review {
    id: string;
    certificateId: string;
    assetId: string;
    taskId: string;
    createdAt: string;
    certificateRecordSha256: string;
    idempotencyKey: string;
    method: 'SAVED_RECORD_REVIEW';
    assessment: FormulaAssessment;
    limitations: string[];
    executionAudit?: Record<string, unknown>;
}
export declare function appendCertificateReview(input: Omit<Review, 'id' | 'createdAt' | 'method' | 'assessment'> & {
    assessment: unknown;
}): Review;
/** Caller enforces creator account access, same as input/evidence fields. */
export declare function publicCertificateReviews(certificateId: string, assetId: string): {
    id: string;
    certificateId: string;
    assetId: string;
    taskId: string;
    createdAt: string;
    method: "SAVED_RECORD_REVIEW";
    bindingStatus: string;
    assessment: {
        schemaVersion: "FORMULA_ASSESSMENT_V1";
        policyVersion: "STRUCTURAL_SUPPORT_V1";
        numeric: {
            recheck?: {
                scope: string;
                status: string;
                checks: {
                    [k: string]: any;
                };
            } | undefined;
            status: "NOT_RECORDED" | "PASS" | "FAIL";
            scope: "NUMERIC_AND_CONSTRAINTS";
            checks: Record<string, boolean>;
        };
        structure: {
            targetDimensions: string[];
            coveredDimensions: string[];
            uncoveredDimensions: string[];
            prominentDimensions: string[];
            uncoveredProminentDimensions: string[];
            unknownDimensions: string[];
            targetCount: number;
            coveredCount: number;
            meaning: "RECORDED_STRUCTURAL_SUPPORT_ONLY";
        };
        conflicts: {
            materialCode: string;
            dimension: string;
            targetBand: string;
            observedBand: string;
            sourceRefs: import("./formula-assessment.js").SourceReference[];
        }[];
        risks: {
            adoptionStatus?: string | undefined;
            reasonCode?: string | undefined;
            dimensions: string[];
            sourceRefs: import("./formula-assessment.js").SourceReference[];
            referenceStatus: string;
            code?: string | undefined;
            type: string;
            severity: string;
        }[];
        physical: {
            status: "NOT_VALIDATED";
        };
        decision: string;
        reasonCodes: string[];
        sensoryAchievement: "NOT_ESTABLISHED";
    } | null | undefined;
    limitations: string[];
}[];
export {};
