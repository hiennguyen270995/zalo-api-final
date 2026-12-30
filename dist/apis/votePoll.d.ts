import type { PollOptions } from "../models/index.js";
export type VotePollResponse = {
    options: PollOptions[];
};
export declare const votePollFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (pollId: number | string, optionIds: number | number[]) => Promise<VotePollResponse>;
