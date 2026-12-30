import { ZaloApiError } from "../Errors/ZaloApiError.js";
import { apiFactory } from "../utils.js";
export const getStickerCategoryInfoFactory = apiFactory()((api, _ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.sticker[0]}/api/message/sticker/category/detail`);
    /**
     * Get info of a sticker category (name, icon, number of stickers...)
     *
     * @param cateId Sticker category ID
     *
     * @throws ZaloApiError
     */
    return async function getStickerCategoryInfo(cateId) {
        if (!cateId)
            throw new ZaloApiError("Missing cateId");
        const params = {
            cid: cateId,
        };
        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams)
            throw new ZaloApiError("Failed to encrypt params");
        const response = await utils.request(utils.makeURL(serviceURL, { params: encryptedParams }), {
            method: "GET",
        });
        return utils.resolve(response);
    };
});
