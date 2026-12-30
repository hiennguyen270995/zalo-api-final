import type { FindUserResponse } from "./findUser.js";
/**
 * Keys are phone numbers in international format (84xxxxxxxxx)
 */
export type GetMultiUsersByPhonesResponse = Record<string, FindUserResponse>;
export declare const getMultiUsersByPhonesFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (phoneNumbers: string | string[], avatarSize?: number) => Promise<GetMultiUsersByPhonesResponse>;
