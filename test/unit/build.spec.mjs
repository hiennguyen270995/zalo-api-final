import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] khung test: API cũ vẫn mã hóa và giải mã đúng`, async () => {
        const { api, requests } = createApi(sdk, { reply: { uid: "u1" } });
        assert.deepEqual(await api.findUser("0901234567"), { uid: "u1" });
        assert.equal(requests[0].url, "https://friend.test/api/friend/profile/get");
        assert.equal(requests[0].params.phone, "84901234567");
    });

    test(`[${name}] khung test: lỗi Zalo thành ZaloApiError có mã`, async () => {
        const { api } = createApi(sdk, { reply: { error: { code: -69, message: "stop" } } });
        await assert.rejects(api.lockPoll(1), (error) => error instanceof sdk.ZaloApiError && error.code === -69);
    });
}
