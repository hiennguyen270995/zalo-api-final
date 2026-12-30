import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] addPollOptions gửi lựa chọn mới dạng chuỗi JSON`, async () => {
        const reply = { options: [] };
        const { api, requests } = createApi(sdk, { reply });
        const options = [{ content: "C", voted: true }];
        assert.deepEqual(await api.addPollOptions({ pollId: "77", options, votedOptionIds: [1] }), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://group.test/api/poll/option/add");
        assert.deepEqual(requests[0].params, {
            poll_id: 77,
            new_options: JSON.stringify(options),
            voted_option_ids: [1],
        });
        await api.addPollOptions({ pollId: 77, options });
        assert.deepEqual(requests[1].params.voted_option_ids, []);
    });

    test(`[${name}] addPollOptions báo lỗi khi không có lựa chọn mới`, async () => {
        const { api, requests } = createApi(sdk);
        await assert.rejects(api.addPollOptions({ pollId: 77, options: [] }), /Missing options/);
        assert.equal(requests.length, 0);
    });

    test(`[${name}] addPollOptions báo lỗi khi thiếu pollId`, async () => {
        const { api, requests } = createApi(sdk);
        await assert.rejects(
            api.addPollOptions({ pollId: 0, options: [{ content: "C", voted: false }] }),
            /Missing pollId/,
        );
        assert.equal(requests.length, 0);
    });
}
