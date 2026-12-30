'use strict';

var ZaloApiError = require('../Errors/ZaloApiError.cjs');
var utils = require('../utils.cjs');

const addPollOptionsFactory = utils.apiFactory()((api, _ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.group[0]}/api/poll/option/add`);
    /**
     * Add new options to a poll
     *
     * @param payload Poll ID and new options
     *
     * @throws ZaloApiError
     */
    return async function addPollOptions(payload) {
        var _a, _b;
        if (!payload.pollId)
            throw new ZaloApiError.ZaloApiError("Missing pollId");
        if (!((_a = payload.options) === null || _a === void 0 ? void 0 : _a.length))
            throw new ZaloApiError.ZaloApiError("Missing options");
        const params = {
            poll_id: Number(payload.pollId),
            new_options: JSON.stringify(payload.options),
            voted_option_ids: ((_b = payload.votedOptionIds) !== null && _b !== void 0 ? _b : []).map(Number),
        };
        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams)
            throw new ZaloApiError.ZaloApiError("Failed to encrypt params");
        const response = await utils.request(utils.makeURL(serviceURL, { params: encryptedParams }), {
            method: "GET",
        });
        return utils.resolve(response);
    };
});

exports.addPollOptionsFactory = addPollOptionsFactory;
