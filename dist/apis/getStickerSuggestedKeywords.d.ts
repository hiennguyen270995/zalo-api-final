export type GetStickerSuggestedKeywordsResponse = {
    keywords: string[];
    expired_time: number;
    word_search: number;
};
export declare const getStickerSuggestedKeywordsFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => () => Promise<GetStickerSuggestedKeywordsResponse>;
