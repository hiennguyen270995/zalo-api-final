import { ZaloApiError } from "../Errors/ZaloApiError.js";
import { apiFactory } from "../utils.js";

export type GetStickerCategoryInfoResponse = {
    id: number;
    name: string;
    desc: string;
    totalImage: number;
    thumbUrl: string;
    iconUrl: string;
    iconPreview: string;
    price: number;
    group: number;
    status: number;
    version: number;
    thumbImg: string;
    source: string;
    type: number;
    sourceUrl: string;
    permission: number;
    expireTime: number;
    is_hidden: number;
    order: number;
};

export const getStickerCategoryInfoFactory = apiFactory<GetStickerCategoryInfoResponse>()((api, _ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.sticker[0]}/api/message/sticker/category/detail`);

    /**
     * Get info of a sticker category (name, icon, number of stickers...)
     *
     * @param cateId Sticker category ID
     *
     * @throws ZaloApiError
     */
    return async function getStickerCategoryInfo(cateId: number) {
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
