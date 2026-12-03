import type { Express } from "express";
export type ScentMode = "passive" | "description" | "formula";
export type AnalysisStatus = "queued" | "analyzing" | "complete" | "failed";
interface FormulaComponent {
    material: string;
    ratio: number;
    role: string;
}
export interface ScentRecommendation {
    id: string;
    mode: ScentMode;
    name: string;
    productLabel: string;
    summary: string;
    story: string;
    sourceSummary: string;
    notes: {
        top: string[];
        heart: string[];
        base: string[];
    };
    signals: string[];
    confidence: number;
    engine: "archive-simulation";
    createdAt: string;
    inputPreview: Record<string, unknown>;
    formula: {
        formulaId: string;
        displayName: string;
        formulaName: string;
        formulaType: string;
        source: string;
        components: FormulaComponent[];
        physicalValidation: boolean;
        safetyNotice: string;
    };
    visual: {
        imageKey: string;
        prompt: string;
    };
    generation: {
        label: "配方档案体验版";
        disclaimer: string;
    };
}
export interface ScentAnalysisJob {
    id: string;
    mode: ScentMode;
    status: AnalysisStatus;
    createdAt: string;
    startedAt: string;
    durationMs: number;
    input: Record<string, unknown>;
    inputPreview: Record<string, unknown>;
    recommendationId?: string;
    error?: string;
}
export declare function getRecommendation(id: string): ScentRecommendation | undefined;
export declare function listRecommendations(): ScentRecommendation[];
export interface RecommendationFormulaSnapshot {
    name: string;
    components: FormulaComponent[];
}
export interface InternalFormulaSnapshot {
    formulaId: string;
    displayName: string;
    formulaName: string;
    formulaType: string;
    source: string;
    components: FormulaComponent[];
    physicalValidation: boolean;
    safetyNotice: string;
}
/**
 * Old recommendation records only contained the narrative result. They remain valid
 * customer records, so an order resolves a deterministic archive formula at purchase
 * time and stores that result on the order. New records already carry the source
 * formula selected during analysis.
 */
export declare function recommendationFormulaSnapshot(recommendation: ScentRecommendation): RecommendationFormulaSnapshot;
export declare function recommendationInternalFormulaSnapshot(recommendation: ScentRecommendation): InternalFormulaSnapshot;
/**
 * Customer-facing recommendation projection. Formula archive metadata is deliberately
 * omitted here; the server keeps the complete record for order snapshots/admin only.
 */
export declare function publicRecommendationView(recommendation: ScentRecommendation): {
    id: string;
    mode: ScentMode;
    name: string;
    productLabel: string;
    summary: string;
    story: string;
    sourceSummary: string;
    notes: {
        top: string[];
        heart: string[];
        base: string[];
    };
    signals: string[];
    createdAt: string;
    formulaStatus: "locked";
    visual: {
        imageKey: string;
    };
    generation: {
        label: "\u914D\u65B9\u6863\u6848\u4F53\u9A8C\u7248";
        disclaimer: string;
    };
};
export declare function registerScentRoutes(app: Express): void;
export {};
