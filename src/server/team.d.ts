import { PersistentMap } from './storage.js';
export declare const creators: PersistentMap<{
    uid: string;
    since: string;
}>;
export declare function isCreator(id?: string): boolean;
