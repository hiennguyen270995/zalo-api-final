import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] getStickerCategoryDetail trả các sticker trong bộ`, async () => {
        const reply = [{ id: 9, cateId: 10, type: 7, stickerUrl: "https://s.png" }];
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.getStickerCategoryDetail(10), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://sticker.test/api/message/sticker/category/sticker_detail");
        assert.deepEqual(requests[0].params, { cid: 10 });
    });

    test(`[${name}] getStickerCategoryDetail báo lỗi khi thiếu id bộ sticker`, async () => {
        const { api, requests } = createApi(sdk);
        await assert.rejects(api.getStickerCategoryDetail(0), /Missing cateId/);
        assert.equal(requests.length, 0);
    });
}
