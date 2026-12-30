import { ZaloApiError } from "../Errors/ZaloApiError.js";
import type { StickerDetail } from "./getStickersDetail.js";
import { apiFactory } from "../utils.js";

export type GetStickerCategoryDetailResponse = StickerDetail[];

export const getStickerCategoryDetailFactory = apiFactory<GetStickerCategoryDetailResponse>()((api, _ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.sticker[0]}/api/message/sticker/category/sticker_detail`);

    /**
     * Get all stickers of a sticker category
     *
     * @param cateId Sticker category ID
     *
     * @throws ZaloApiError
     */
    return async function getStickerCategoryDetail(cateId: number) {
        if (!cateId) throw new ZaloApiError("Missing cateId");

        const params = {
            cid: cateId,
        };

        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

        const response = await utils.request(utils.makeURL(serviceURL, { params: encryptedParams }), {
            method: "GET",
        });

        return utils.resolve(response);
    };
});
