import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] getStickerSuggestedKeywords trả từ khóa gợi ý`, async () => {
        const reply = { keywords: ["vui", "buồn"], expired_time: 1, word_search: 1 };
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.getStickerSuggestedKeywords(), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://sticker.test/api/message/sticker/suggest/keywords");
        assert.deepEqual(requests[0].params, { imei: "imei-1" });
    });
}
