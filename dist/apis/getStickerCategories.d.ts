export type GetStickerCategoriesResponse = {
    dataUrl: string;
    cs: string;
    exCateIds: number[];
    /**
     * Category ids, or objects that contain the id
     */
    data: unknown[];
};
export declare const getStickerCategoriesFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => () => Promise<GetStickerCategoriesResponse>;
