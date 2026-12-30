'use strict';

var ZaloApiError = require('../Errors/ZaloApiError.cjs');
var utils = require('../utils.cjs');

const PAGE_SIZE = 50;
const getCloudMessageFactory = utils.apiFactory()((api, ctx, utils) => {
    /**
     * Get one page (up to 50 messages) of the message history of a group, newest first
     *
     * @param groupId Group ID
     * @param lastMsgId `lastMsgId` of the previous page, omit to get the latest messages
     * @param options Additional options
     *
     * @throws ZaloApiError code -69: nothing more to load, stop paging
     */
    return async function getCloudMessage(groupId, lastMsgId, options = {}) {
        var _a, _b;
        if (!groupId)
            throw new ZaloApiError.ZaloApiError("Missing groupId");
        // Read the service here, not in the factory: factories run at login, an account without it must still log in
        const baseURL = (_a = api.zpwServiceMap.group_cloud_message) === null || _a === void 0 ? void 0 : _a[0];
        if (!baseURL)
            throw new ZaloApiError.ZaloApiError('Zalo service "group_cloud_message" unavailable');
        const params = {
            groupId: String(groupId).replace(/^g/, ""),
            globalMsgId: lastMsgId ? String(lastMsgId) : "0",
            count: PAGE_SIZE,
            msgIds: (_b = options.localMsgIds) !== null && _b !== void 0 ? _b : [],
            imei: ctx.imei,
            // 1: first load of the newest messages, 3: load older messages from the cursor
            src: lastMsgId ? 3 : 1,
        };
        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams)
            throw new ZaloApiError.ZaloApiError("Failed to encrypt params");
        const path = options.isOld ? "getoldv2" : "getrecentv2";
        const response = await utils.request(utils.makeURL(`${baseURL}/api/cm/${path}`, { params: encryptedParams, nretry: 0 }), { method: "GET" });
        return utils.resolve(response, (result) => {
            var _a;
            const data = (_a = (typeof result.data == "string" ? JSON.parse(result.data) : result.data)) !== null && _a !== void 0 ? _a : {};
            return Object.assign(Object.assign({}, data), { groupMsgs: Array.isArray(data.groupMsgs) ? data.groupMsgs : [] });
        });
    };
});

exports.getCloudMessageFactory = getCloudMessageFactory;
