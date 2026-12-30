import { ZaloApiError } from "../Errors/ZaloApiError.js";
import { apiFactory } from "../utils.js";
export const searchGiphyGifFactory = apiFactory()((api, _ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.sticker[0]}/api/message/giphy/search`);
    /**
     * Search GIFs on Giphy
     *
     * @param keyword Keyword to search for
     * @param offset Number of GIFs to skip (default: 0)
     * @param limit Maximum number of GIFs to return (default: 24)
     *
     * @throws ZaloApiError
     */
    return async function searchGiphyGif(keyword, offset = 0, limit = 24) {
        if (!keyword)
            throw new ZaloApiError("Missing keyword");
        const params = {
            keyword: keyword,
            offset: offset,
            limit: limit,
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
