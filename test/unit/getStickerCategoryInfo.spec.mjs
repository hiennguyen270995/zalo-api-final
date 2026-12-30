import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] getStickerCategoryInfo trả thông tin bộ sticker`, async () => {
        const reply = { id: 10, name: "Mèo", iconUrl: "https://icon" };
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.getStickerCategoryInfo(10), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://sticker.test/api/message/sticker/category/detail");
        assert.deepEqual(requests[0].params, { cid: 10 });
    });

    test(`[${name}] getStickerCategoryInfo báo lỗi khi thiếu id bộ sticker`, async () => {
        const { api, requests } = createApi(sdk);
        await assert.rejects(api.getStickerCategoryInfo(0), /Missing cateId/);
        assert.equal(requests.length, 0);
    });
}
