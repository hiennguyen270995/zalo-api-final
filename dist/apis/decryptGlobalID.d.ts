/**
 * Encrypted ID -> real user ID / group ID. IDs that Zalo cannot resolve are missing.
 */
export type DecryptGlobalIDResponse = Record<string, string>;
export declare const decryptGlobalIDFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (ids: string | string[]) => Promise<DecryptGlobalIDResponse>;
