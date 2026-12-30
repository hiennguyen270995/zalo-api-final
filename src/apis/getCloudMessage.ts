import { ZaloApiError } from "../Errors/ZaloApiError.js";
import type { TGroupMessage } from "../models/index.js";
import { apiFactory } from "../utils.js";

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

const PAGE_SIZE = 50;

export const getCloudMessageFactory = apiFactory<GetCloudMessageResponse>()((api, ctx, utils) => {
    /**
     * Get one page (up to 50 messages) of the message history of a group, newest first
     *
     * @param groupId Group ID
     * @param lastMsgId `lastMsgId` of the previous page, omit to get the latest messages
     * @param options Additional options
     *
     * @throws ZaloApiError code -69: nothing more to load, stop paging
     */
    return async function getCloudMessage(
        groupId: string,
        lastMsgId?: string | null,
        options: GetCloudMessageOptions = {},
    ) {
        if (!groupId) throw new ZaloApiError("Missing groupId");

        // Read the service here, not in the factory: factories run at login, an account without it must still log in
        const baseURL = api.zpwServiceMap.group_cloud_message?.[0];
        if (!baseURL) throw new ZaloApiError('Zalo service "group_cloud_message" unavailable');

        const params = {
            groupId: String(groupId).replace(/^g/, ""),
            globalMsgId: lastMsgId ? String(lastMsgId) : "0",
            count: PAGE_SIZE,
            msgIds: options.localMsgIds ?? [],
            imei: ctx.imei,
            // 1: first load of the newest messages, 3: load older messages from the cursor
            src: lastMsgId ? 3 : 1,
        };

        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

        const path = options.isOld ? "getoldv2" : "getrecentv2";
        const response = await utils.request(
            utils.makeURL(`${baseURL}/api/cm/${path}`, { params: encryptedParams, nretry: 0 }),
            { method: "GET" },
        );

        return utils.resolve(response, (result) => {
            const data = (typeof result.data == "string" ? JSON.parse(result.data) : result.data) ?? {};

            return { ...data, groupMsgs: Array.isArray(data.groupMsgs) ? data.groupMsgs : [] };
        });
    };
});
