import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] searchSticker gửi đúng từ khóa và giới hạn`, async () => {
        const reply = [{ sticker_id: 5, cate_id: 1, type: 7 }];
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.searchSticker("xin chào", 60), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://sticker.test/api/message/sticker/search");
        assert.deepEqual(requests[0].params, { keyword: "xin chào", limit: 60, srcType: 0, imei: "imei-1" });
        await api.searchSticker("hi");
        assert.equal(requests[1].params.limit, 50);
    });

    test(`[${name}] searchSticker báo lỗi khi thiếu từ khóa, không gọi Zalo`, async () => {
        const { api, requests } = createApi(sdk);
        await assert.rejects(api.searchSticker(""), /Missing keyword/);
        assert.equal(requests.length, 0);
    });
}
