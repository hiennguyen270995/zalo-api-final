import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] decryptGlobalID: nhận một hoặc nhiều id`, async () => {
        const { api, requests } = createApi(sdk, { reply: { data: { n1: "u1" } } });
        assert.deepEqual(await api.decryptGlobalID(["n1", "n2"]), { n1: "u1" });
        await api.decryptGlobalID("n1");
        assert.deepEqual(await createApi(sdk, { reply: null }).api.decryptGlobalID("n1"), {});
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://profile.test/api/gid/decrypt");
        assert.deepEqual(requests[0].params, { globalUids: '["n1","n2"]' });
        assert.deepEqual(requests[1].params, { globalUids: '["n1"]' });
    });

    test(`[${name}] decryptGlobalID: thiếu id thì không gọi Zalo, lỗi Zalo giữ mã`, async () => {
        const { api, requests } = createApi(sdk);
        for (const ids of [[], "", ["n1", ""], undefined]) await assert.rejects(api.decryptGlobalID(ids), /Missing/);
        assert.equal(requests.length, 0);
        const failed = createApi(sdk, { reply: { error: { code: 5, message: "x" } } });
        await assert.rejects(failed.api.decryptGlobalID("n1"), { code: 5 });
    });
}
