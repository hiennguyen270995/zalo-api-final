import { ZaloApiError } from "../Errors/ZaloApiError.js";
import type { PollOptions } from "../models/index.js";
import { apiFactory } from "../utils.js";

export type VotePollResponse = {
    options: PollOptions[];
};

export const votePollFactory = apiFactory<VotePollResponse>()((api, ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.group[0]}/api/poll/vote`);

    /**
     * Vote on a poll
     *
     * @param pollId Poll ID
     * @param optionIds Option ID(s) to vote for, an empty array removes your votes
     *
     * @throws ZaloApiError
     */
    return async function votePoll(pollId: number | string, optionIds: number | number[]) {
        if (!pollId) throw new ZaloApiError("Missing pollId");
        if (optionIds === undefined || optionIds === null) throw new ZaloApiError("Missing optionIds");

        const params = {
            poll_id: Number(pollId),
            option_ids: (Array.isArray(optionIds) ? optionIds : [optionIds]).map(Number),
            imei: ctx.imei,
        };

        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

        const response = await utils.request(utils.makeURL(serviceURL, { params: encryptedParams }), {
            method: "GET",
        });

        return utils.resolve(response);
    };
});
