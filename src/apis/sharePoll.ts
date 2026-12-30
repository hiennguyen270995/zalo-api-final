import { ZaloApiError } from "../Errors/ZaloApiError.js";
import { apiFactory } from "../utils.js";

export type SharePollResponse = "";

export const sharePollFactory = apiFactory<SharePollResponse>()((api, ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.group[0]}/api/poll/share`);

    /**
     * Share a poll
     *
     * @param pollId Poll ID
     *
     * @throws ZaloApiError
     */
    return async function sharePoll(pollId: number | string) {
        if (!pollId) throw new ZaloApiError("Missing pollId");

        const params = {
            poll_id: Number(pollId),
            imei: ctx.imei,
        };

        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

        const response = await utils.request(serviceURL, {
            method: "POST",
            body: new URLSearchParams({
                params: encryptedParams,
            }),
        });

        return utils.resolve(response);
    };
});
