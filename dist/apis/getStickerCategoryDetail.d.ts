import type { StickerDetail } from "./getStickersDetail.js";
export type GetStickerCategoryDetailResponse = StickerDetail[];
export declare const getStickerCategoryDetailFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (cateId: number) => Promise<GetStickerCategoryDetailResponse>;
