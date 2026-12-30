import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] getStickerCategories trả danh sách bộ sticker`, async () => {
        const reply = { data: [10, 11], exCateIds: [], dataUrl: "", cs: "" };
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.getStickerCategories(), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://sticker.test/api/message/sticker/category/list/v2");
        assert.deepEqual(requests[0].params, {});
    });
}
