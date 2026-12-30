'use strict';

var ZaloApiError = require('../Errors/ZaloApiError.cjs');
var utils = require('../utils.cjs');

const getStickerCategoryDetailFactory = utils.apiFactory()((api, _ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.sticker[0]}/api/message/sticker/category/sticker_detail`);
    /**
     * Get all stickers of a sticker category
     *
     * @param cateId Sticker category ID
     *
     * @throws ZaloApiError
     */
    return async function getStickerCategoryDetail(cateId) {
        if (!cateId)
            throw new ZaloApiError.ZaloApiError("Missing cateId");
        const params = {
            cid: cateId,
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

exports.getStickerCategoryDetailFactory = getStickerCategoryDetailFactory;
