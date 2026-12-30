import type { GiphyGif } from "../models/index.js";
export type GetGiphyGifTrendingResponse = {
    data_list: GiphyGif[];
    has_more: number;
};
export declare const getGiphyGifTrendingFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (offset?: number, limit?: number) => Promise<GetGiphyGifTrendingResponse>;
