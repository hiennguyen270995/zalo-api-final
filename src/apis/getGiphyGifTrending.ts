import { ZaloApiError } from "../Errors/ZaloApiError.js";
import type { GiphyGif } from "../models/index.js";
import { apiFactory } from "../utils.js";

export type GetGiphyGifTrendingResponse = {
    data_list: GiphyGif[];
    has_more: number;
};

export const getGiphyGifTrendingFactory = apiFactory<GetGiphyGifTrendingResponse>()((api, ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.sticker[0]}/api/message/giphy/trending`);

    /**
     * Get trending GIFs on Giphy
     *
     * @param offset Number of GIFs to skip (default: 0)
     * @param limit Maximum number of GIFs to return (default: 24)
     *
     * @throws ZaloApiError
     */
    return async function getGiphyGifTrending(offset: number = 0, limit: number = 24) {
        const params = {
            offset: offset,
            limit: limit,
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
