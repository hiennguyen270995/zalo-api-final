import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] searchGiphyGif gửi từ khóa và phân trang`, async () => {
        const reply = { data_list: [{ id: "g1", original: { url: "https://g.gif" } }], has_more: 1 };
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.searchGiphyGif("mèo", 24, 12), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://sticker.test/api/message/giphy/search");
        assert.deepEqual(requests[0].params, { keyword: "mèo", offset: 24, limit: 12 });
        await api.searchGiphyGif("mèo");
        assert.deepEqual(requests[1].params, { keyword: "mèo", offset: 0, limit: 24 });
    });

    test(`[${name}] searchGiphyGif báo lỗi khi thiếu từ khóa`, async () => {
        const { api, requests } = createApi(sdk);
        await assert.rejects(api.searchGiphyGif(""), /Missing keyword/);
        assert.equal(requests.length, 0);
    });
}
