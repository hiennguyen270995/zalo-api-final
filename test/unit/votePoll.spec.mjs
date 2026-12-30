import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] votePoll gửi một hoặc nhiều lựa chọn, mảng rỗng là bỏ phiếu`, async () => {
        const reply = { options: [{ option_id: 1, content: "A", votes: 1, voted: true, voters: [] }] };
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.votePoll("77", [1, 2]), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://group.test/api/poll/vote");
        assert.deepEqual(requests[0].params, { poll_id: 77, option_ids: [1, 2], imei: "imei-1" });
        await api.votePoll(77, 0);
        assert.deepEqual(requests[1].params.option_ids, [0]);
        await api.votePoll(77, []);
        assert.deepEqual(requests[2].params.option_ids, []);
    });

    test(`[${name}] votePoll không tự bỏ phiếu khi quên optionIds`, async () => {
        const { api, requests } = createApi(sdk);
        await assert.rejects(api.votePoll(77), /Missing optionIds/);
        assert.equal(requests.length, 0);
    });

    test(`[${name}] votePoll báo lỗi khi thiếu pollId`, async () => {
        const { api, requests } = createApi(sdk);
        await assert.rejects(api.votePoll(0, [1]), /Missing pollId/);
        assert.equal(requests.length, 0);
    });
}
