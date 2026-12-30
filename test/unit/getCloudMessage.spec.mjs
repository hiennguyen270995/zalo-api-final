import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] getCloudMessage: trang đầu lấy tin mới nhất, bỏ chữ g ở groupId`, async () => {
        const reply = { groupMsgs: [{ msgId: "9" }], lastMsgId: "9", hasMore: 1, isOld: 1 };
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.getCloudMessage("g123"), reply);
        assert.equal(requests[0].method, "GET");
        assert.equal(requests[0].url, "https://group-cloud-message.test/api/cm/getrecentv2");
        assert.equal(requests[0].query.nretry, "0");
        assert.deepEqual(requests[0].params, {
            groupId: "123",
            globalMsgId: "0",
            count: 50,
            msgIds: [],
            imei: "imei-1",
            src: 1,
        });
    });

    test(`[${name}] getCloudMessage: trang sau dùng con trỏ và kho tin cũ`, async () => {
        const { api, requests } = createApi(sdk);
        await api.getCloudMessage("123", "9", { isOld: 1, localMsgIds: ["8"] });
        assert.equal(requests[0].url, "https://group-cloud-message.test/api/cm/getoldv2");
        assert.equal(requests[0].params.globalMsgId, "9");
        assert.equal(requests[0].params.src, 3);
        assert.deepEqual(requests[0].params.msgIds, ["8"]);
        await api.getCloudMessage("123", "9", { isOld: 0 });
        assert.equal(requests[1].url, "https://group-cloud-message.test/api/cm/getrecentv2");
    });

    test(`[${name}] getCloudMessage: đọc được dữ liệu dạng chuỗi và trang rỗng`, async () => {
        const text = createApi(sdk, { reply: JSON.stringify({ groupMsgs: [{ msgId: "1" }], hasMore: 0 }) });
        assert.deepEqual(await text.api.getCloudMessage("1"), { groupMsgs: [{ msgId: "1" }], hasMore: 0 });
        for (const reply of [null, { groupMsgs: null }]) {
            const empty = createApi(sdk, { reply });
            assert.deepEqual((await empty.api.getCloudMessage("1")).groupMsgs, []);
        }
    });

    test(`[${name}] getCloudMessage: giữ mã -69 và lỗi HTTP 404`, async () => {
        const stop = createApi(sdk, { reply: { error: { code: -69, message: "Stop retry" } } });
        await assert.rejects(stop.api.getCloudMessage("1"), (error) => error.code === -69);
        const gone = createApi(sdk, { reply: { status: 404 } });
        await assert.rejects(gone.api.getCloudMessage("1"), /status code 404/);
    });

    test(`[${name}] getCloudMessage: tài khoản thiếu service vẫn dựng được API, chỉ lỗi khi gọi`, async () => {
        const { api, requests } = createApi(sdk, { missing: ["group_cloud_message"] });
        await assert.rejects(api.getCloudMessage("1"), /group_cloud_message/);
        await assert.rejects(api.getCloudMessage(""), /Missing groupId/);
        assert.equal(requests.length, 0);
    });
}
