import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] getGiphyGifTrending phân trang GIF thịnh hành`, async () => {
        const reply = { data_list: [], has_more: 0 };
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.getGiphyGifTrending(48, 12), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://sticker.test/api/message/giphy/trending");
        assert.deepEqual(requests[0].params, { offset: 48, limit: 12, imei: "imei-1" });
        await api.getGiphyGifTrending();
        assert.deepEqual(requests[1].params, { offset: 0, limit: 24, imei: "imei-1" });
    });
}
