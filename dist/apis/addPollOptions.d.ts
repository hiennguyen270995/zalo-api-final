import type { PollOptions } from "../models/index.js";
export type AddPollOptionsPayload = {
    pollId: number | string;
    /**
     * New options, `voted` to vote for the option right away
     */
    options: {
        content: string;
        voted: boolean;
    }[];
    /**
     * IDs of the existing options that you vote for (default: [])
     */
    votedOptionIds?: number[];
};
export type AddPollOptionsResponse = {
    options: PollOptions[];
};
export declare const addPollOptionsFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (payload: AddPollOptionsPayload) => Promise<AddPollOptionsResponse>;
