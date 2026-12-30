import type { TGroupMessage } from "../models/index.js";
export type GetCloudMessageOptions = {
    /**
     * `isOld` of the previous page: the next page is in the old message storage (default: false)
     */
    isOld?: boolean | number;
    /**
     * IDs of the messages you already have in the range being loaded (default: [])
     */
    localMsgIds?: string[];
};
export type GetCloudMessageResponse = {
    /**
     * Raw messages, `idTo` may be missing. Use `new GroupMessage(ownId, message)` to wrap them.
     */
    groupMsgs: TGroupMessage[];
    /**
     * Cursor of the next (older) page
     */
    lastMsgId: string;
    minMsgId: string;
    maxMsgId: string;
    msgJumpId: string;
    /**
     * 1 when there are older messages
     */
    hasMore: number;
    /**
     * 1 when the next page is in the old message storage, pass it back as `options.isOld`
     */
    isOld: number;
    /**
     * 1 when Zalo filtered messages of this page, stop paging if the page is also empty
     */
    isFiltered: number;
    isFilteredByPhase: number;
    isFilteredByTimeJoin: number;
    rootMsgId: string | null;
    isRootDel: number;
    tsJoinGroup: number | null;
};
export declare const getCloudMessageFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (groupId: string, lastMsgId?: string | null, options?: GetCloudMessageOptions) => Promise<GetCloudMessageResponse>;
