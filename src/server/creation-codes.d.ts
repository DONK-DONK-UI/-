export declare function issueCodes(count: number): string[];
export declare function listCodes(): {
    suffix: string;
    issuedAt: string;
    revokedAt?: string;
    usedAt?: string;
    orderNumber?: string;
    id: string;
}[];
export declare function revokeCode(id: string): boolean;
export declare function redeemCode(uid: string, id: string, input: unknown): {
    error: string;
    order?: undefined;
} | {
    order: import("./orders.js").AppOrder;
    error?: undefined;
};
