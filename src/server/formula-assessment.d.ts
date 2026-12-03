export interface SourceReference {
    kind: string;
    ref: string;
    dimension?: string;
    referenceStatus?: string;
}
export declare function sanitizeFormulaAssessment(value: unknown): {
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
        sourceRefs: SourceReference[];
    }[];
    risks: {
        adoptionStatus?: string | undefined;
        reasonCode?: string | undefined;
        dimensions: string[];
        sourceRefs: SourceReference[];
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
} | undefined;
export type FormulaAssessment = NonNullable<ReturnType<typeof sanitizeFormulaAssessment>>;
export declare function sanitizeExecutionAudit(value: unknown): Record<string, unknown> | undefined;
