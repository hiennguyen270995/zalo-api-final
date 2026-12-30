import assert from "node:assert/strict";
import test from "node:test";
import { builds, createApi } from "./helper.mjs";

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] getRelatedFriendGroup gửi POST với danh sách bạn`, async () => {
        const reply = { groupRelateds: { u1: ["g1", "g2"] } };
        const { api, requests } = createApi(sdk, { reply });
        assert.deepEqual(await api.getRelatedFriendGroup("u1"), reply);
        assert.equal(requests[0].method, "POST");
        assert.equal(requests[0].url, "https://friend.test/api/friend/group/related");
        assert.deepEqual(requests[0].params, { friend_ids: '["u1"]', imei: "imei-1" });
        await api.getRelatedFriendGroup(["u1", "u2"]);
        assert.equal(requests[1].params.friend_ids, '["u1","u2"]');
    });

    test(`[${name}] getRelatedFriendGroup báo lỗi rõ khi sai kiểu tham số`, async () => {
        const { api, requests } = createApi(sdk);
        for (const input of ["", [], undefined, { friendId: "u1" }]) {
            await assert.rejects(api.getRelatedFriendGroup(input), /Missing friendId/);
        }
        assert.equal(requests.length, 0);
    });
}
