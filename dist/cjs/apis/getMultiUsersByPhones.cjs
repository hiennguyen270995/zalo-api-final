'use strict';

var ZaloApiError = require('../Errors/ZaloApiError.cjs');
var utils = require('../utils.cjs');

const getMultiUsersByPhonesFactory = utils.apiFactory()((api, ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.friend[0]}/api/friend/profile/multiget`);
    /**
     * Find many users by phone numbers in one request
     *
     * @param phoneNumbers Phone number(s), every character that is not a digit is ignored
     * @param avatarSize Avatar size (default: 240)
     *
     * @throws ZaloApiError
     */
    return async function getMultiUsersByPhones(phoneNumbers, avatarSize = 240) {
        const phones = (Array.isArray(phoneNumbers) ? phoneNumbers : [phoneNumbers])
            .map((phone) => String(phone !== null && phone !== void 0 ? phone : "").replace(/\D/g, ""))
            .filter((phone) => phone.length > 0)
            .map((phone) => (phone.startsWith("0") && ctx.language == "vi" ? "84" + phone.slice(1) : phone));
        if (phones.length == 0)
            throw new ZaloApiError.ZaloApiError("Missing phoneNumbers");
        const params = {
            phones: phones,
            avatar_size: avatarSize,
            language: ctx.language,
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

exports.getMultiUsersByPhonesFactory = getMultiUsersByPhonesFactory;
