import { ZaloApiError } from "../Errors/ZaloApiError.js";
import { apiFactory } from "../utils.js";
export const getGiphyGifTrendingFactory = apiFactory()((api, ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.sticker[0]}/api/message/giphy/trending`);
    /**
     * Get trending GIFs on Giphy
     *
     * @param offset Number of GIFs to skip (default: 0)
     * @param limit Maximum number of GIFs to return (default: 24)
     *
     * @throws ZaloApiError
     */
    return async function getGiphyGifTrending(offset = 0, limit = 24) {
        const params = {
            offset: offset,
            limit: limit,
            imei: ctx.imei,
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
