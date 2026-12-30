import { ZaloApiError } from "../Errors/ZaloApiError.js";
import type { PollOptions } from "../models/index.js";
import { apiFactory } from "../utils.js";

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

export const addPollOptionsFactory = apiFactory<AddPollOptionsResponse>()((api, _ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.group[0]}/api/poll/option/add`);

    /**
     * Add new options to a poll
     *
     * @param payload Poll ID and new options
     *
     * @throws ZaloApiError
     */
    return async function addPollOptions(payload: AddPollOptionsPayload) {
        if (!payload.pollId) throw new ZaloApiError("Missing pollId");
        if (!payload.options?.length) throw new ZaloApiError("Missing options");

        const params = {
            poll_id: Number(payload.pollId),
            new_options: JSON.stringify(payload.options),
            voted_option_ids: (payload.votedOptionIds ?? []).map(Number),
        };

        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

        const response = await utils.request(utils.makeURL(serviceURL, { params: encryptedParams }), {
            method: "GET",
        });

        return utils.resolve(response);
    };
});
