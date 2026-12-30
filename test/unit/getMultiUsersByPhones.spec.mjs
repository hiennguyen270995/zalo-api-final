import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] getMultiUsersByPhones chuẩn hóa số và tra một lần`, async () => {
        const reply = { 84901234567: { uid: "u1" } };
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.getMultiUsersByPhones(["0901 234 567", "+84 912.345.678", ""]), reply);
        assert.equal(requests.length, 1);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://friend.test/api/friend/profile/multiget");
        assert.deepEqual(requests[0].params, {
            phones: ["84901234567", "84912345678"],
            avatar_size: 240,
            language: "vi",
        });
    });

    test(`[${name}] getMultiUsersByPhones nhận một số, giữ số 0 khi ngôn ngữ không phải vi`, async () => {
        const { api, requests } = createApi(sdk, { language: "en" });
        await api.getMultiUsersByPhones("0901234567", 120);
        assert.deepEqual(requests[0].params, { phones: ["0901234567"], avatar_size: 120, language: "en" });
    });

    test(`[${name}] getMultiUsersByPhones báo lỗi khi không có số nào`, async () => {
        const { api, requests } = createApi(sdk);
        for (const input of [[], "", ["", "abc"], undefined]) {
            await assert.rejects(api.getMultiUsersByPhones(input), /Missing phoneNumbers/);
        }
        assert.equal(requests.length, 0);
    });
}
