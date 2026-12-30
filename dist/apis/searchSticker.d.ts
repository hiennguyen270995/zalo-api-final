export type StickerBasic = {
    type: number;
    cate_id: number;
    sticker_id: number;
};
export type SearchStickerResponse = StickerBasic[];
export declare const searchStickerFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (keyword: string, limit?: number) => Promise<SearchStickerResponse>;
