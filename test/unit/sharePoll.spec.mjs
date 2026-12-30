import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] sharePoll gửi POST với id bình chọn`, async () => {
        const { api, requests } = createApi(sdk, { reply: "" });
        assert.equal(await api.sharePoll("77"), "");
        assert.equal(requests[0].method, "POST");
        assert.equal(requests[0].url, "https://group.test/api/poll/share");
        assert.deepEqual(requests[0].params, { poll_id: 77, imei: "imei-1" });
    });

    test(`[${name}] sharePoll báo lỗi khi thiếu pollId`, async () => {
        const { api, requests } = createApi(sdk);
        await assert.rejects(api.sharePoll(0), /Missing pollId/);
        assert.equal(requests.length, 0);
    });
}
