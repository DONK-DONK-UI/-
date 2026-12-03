export declare const databaseFile: string;
export declare const database: any;
export declare function transaction<T>(fn: () => T): T;
/** Every read is a detached snapshot. Failed writes cannot poison an in-memory cache. */
export declare class PersistentMap<T> {
    readonly namespace: string;
    constructor(namespace: string, legacyFile?: string, normalize?: (v: unknown) => T | null);
    get(id: string): T | undefined;
    set(id: string, value: T): this;
    has(id: string): boolean;
    keys(): string[];
    delete(id: string): boolean;
    values(): IterableIterator<T>;
    entries(): IterableIterator<[string, T]>;
    [Symbol.iterator](): IterableIterator<[string, T]>;
    private entriesArray;
    get size(): number;
}
export declare function consumeRate(key: string, limit: number, windowMs?: number): boolean;
