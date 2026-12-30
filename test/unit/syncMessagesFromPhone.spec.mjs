import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { startPhone } from "./fakePhone.mjs";
import { builds, createApi, gidResponse } from "./helper.mjs";

/** 65 hội thoại (3 đợt tin: 30 + 30 + 5), hội thoại chẵn là nhóm */
const CONVERSATIONS = Array.from({ length: 65 }, (_, i) => ({
    convId: `n${i}`,
    convType: i % 2 ? 1 : 2,
    lastTs: 1000 + i,
    lastGlobalId: String(500 + i),
}));
const partitionOf = ({ convId, convType }) => `${convType === 2 ? "group" : "oneone"}/${convId}`;
const MESSAGES = Object.fromEntries(
    CONVERSATIONS.map((c, i) => [
        partitionOf(c),
        [
            { senderId: "s2", clientId: "2", globalId: "9007199254740993", timestamp: 20, content: `sau ${i}` },
            { senderId: "s1", clientId: "1", globalId: "0", timestamp: 10, content: `trước ${i}` },
        ],
    ]),
);

async function connect(t, sdk, { decrypt, ...phoneOptions } = {}) {
    const phone = await startPhone({ conversations: CONVERSATIONS, messages: MESSAGES, ...phoneOptions });
    const asked = [];
    const resolve = (ids) => {
        asked.push(ids);
        return decrypt ? decrypt(ids) : Object.fromEntries(ids.map((id) => [id, `real-${id}`]));
    };
    const fetch = (url) => (url.includes("/api/gid/decrypt") ? gidResponse(url, resolve) : phone.fetch(url));
    const { api, requests } = createApi(sdk, { fetch, wsUrl: phone.url });
    api.listener.on("error", () => {});
    const start = async () => {
        const ready = once(api.listener, "cipher_key");
        api.listener.start();
        await ready;
    };
    await start();
    t.after(() => {
        api.listener.stop();
        return phone.close();
    });
    /** Chờ kết nối cũ đóng hẳn rồi kết nối lại */
    const reconnect = async () => {
        while (api.listener.ws) await once(api.listener, "disconnected");
        await start();
    };
    return { api, phone, asked, requests, reconnect };
}
const fast = { from: 5, requestGapMs: 0, confirmTimeout: 2000, batchTimeout: 2000 };

for (const [name, sdk] of Object.entries(builds)) {
    test(`[${name}] syncMessagesFromPhone: lấy hội thoại và tin theo từng đợt, giải id, tin thường vẫn nhận`, async (t) => {
        const { api, phone, asked } = await connect(t, sdk);
        const received = [];
        api.listener.on("message", (message) => received.push(message.data.content));
        const socket = api.listener.ws;
        const handlers = socket.listenerCount("message");
        const progress = [];
        const result = await api.syncMessagesFromPhone({
            ...fast,
            deviceName: "CRM",
            onProgress: (event) => {
                progress.push(event);
                if (event.type === "conversations") phone.sendMessage({ uidFrom: "u9", idTo: "0", content: "chào" });
            },
        });

        assert.deepEqual(result.errors, []);
        assert.equal(result.resumes, 0);
        assert.equal(result.conversations.length, 65);
        const [latest] = result.conversations;
        assert.deepEqual(
            { ...latest, messages: latest.messages.length },
            {
                threadId: "real-n64",
                type: sdk.ThreadType.Group,
                lastTs: 1064,
                lastMsgId: "564",
                lastCliMsgId: "0",
                respondedByMe: false,
                partition: "group/n64",
                messages: 2,
            },
        );
        assert.equal(result.conversations[1].type, sdk.ThreadType.User);
        assert.deepEqual(latest.messages, [
            {
                msgId: "0",
                cliMsgId: "1",
                uidFrom: "real-s1",
                ts: 10,
                msgType: 0,
                status: sdk.SyncMessageStatus.Received,
                content: "trước 64",
                meta: undefined,
            },
            {
                msgId: "9007199254740993",
                cliMsgId: "2",
                uidFrom: "real-s2",
                ts: 20,
                msgType: 0,
                status: sdk.SyncMessageStatus.Received,
                content: "sau 64",
                meta: undefined,
            },
        ]);

        assert.deepEqual(
            phone.requests.map(({ req, ussidx, deviceName }) => [req.type, req.queries.length, ussidx, deviceName]),
            [
                ["conversation", 1, 0, "CRM"],
                ["message", 30, 1, "CRM"],
                ["message", 30, 2, "CRM"],
                ["message", 5, 3, "CRM"],
            ],
        );
        assert.deepEqual(phone.requests[1].req.queries[0], {
            partition: "group/n0",
            from: 5,
            to: 1000,
            limit: 2147483647,
        });
        assert.equal(new Set(phone.requests.map(({ ik }) => ik)).size, 1, "một khóa định danh cho cả lần");
        assert.equal(phone.commands.filter(({ cmd, data }) => cmd === 591 && data.reason === 1).length, 4);
        assert.ok(asked.every((ids) => ids.length <= 50));
        assert.equal(asked.flat().length, new Set(asked.flat()).size, "mỗi id chỉ hỏi Zalo một lần");

        assert.deepEqual(
            progress.find(({ type }) => type === "conversations"),
            { type: "conversations", total: 65 },
        );
        assert.deepEqual(progress.at(-1), {
            type: "messages",
            conversations: 65,
            totalConversations: 65,
            messages: 130,
        });
        assert.deepEqual(received, ["chào"], "listener vẫn nhận tin thường, đúng một lần");
        assert.equal(phone.connections, 1, "không mở kết nối thứ hai");
        assert.equal(socket.listenerCount("message"), handlers, "gỡ bộ nghe sau khi xong");
    });

    test(`[${name}] syncMessagesFromPhone: kết nối đứt giữa chừng -> nối lại, gửi lại đúng đợt đó, không mất hay lặp`, async (t) => {
        const { api, phone, reconnect } = await connect(t, sdk, { onRequest: (n) => (n === 2 ? "drop" : undefined) });
        const batches = [];
        const events = [];
        const result = await api.syncMessagesFromPhone({
            ...fast,
            reconnect,
            onBatch: async (conversations) => batches.push(conversations),
            onProgress: ({ type, attempt, request }) => attempt && events.push([type, attempt, request]),
        });
        assert.equal(result.resumes, 1);
        assert.deepEqual(events, [
            ["resuming", 1, "message"],
            ["resumed", 1, "message"],
        ]);
        assert.deepEqual(phone.requests[3].req, phone.requests[2].req);
        assert.deepEqual(
            phone.requests.map(({ ussidx }) => ussidx),
            [0, 1, 2, 3, 4],
        );
        assert.equal(new Set(phone.requests.map(({ ik }) => ik)).size, 1, "cùng khóa nên điện thoại không hỏi lại");
        assert.equal(new Set(phone.requests.map(({ ek }) => ek)).size >= 1, true);
        assert.deepEqual(
            batches.map((batch) => batch.length),
            [30, 30, 5],
        );
        assert.equal(new Set(batches.flat().map(({ threadId }) => threadId)).size, 65);
        assert.ok(batches.flat().every(({ messages }) => messages.length === 2));
        assert.ok(
            result.conversations.every(({ messages }) => messages.length === 0),
            "có onBatch thì không giữ tin trong bộ nhớ",
        );
    });

    test(`[${name}] syncMessagesFromPhone: đứt mà không có reconnect hoặc hết lượt -> WS_CLOSED`, async (t) => {
        const once = await connect(t, sdk, { onRequest: (n) => (n === 1 ? "drop" : undefined) });
        await assert.rejects(once.api.syncMessagesFromPhone(fast), (error) => {
            assert.ok(error instanceof sdk.ZaloSyncError);
            assert.equal(error.code, sdk.SyncErrorCode.ConnectionClosed);
            return true;
        });
        const always = await connect(t, sdk, { onRequest: (n) => (n >= 1 ? "drop" : undefined) });
        const run = always.api.syncMessagesFromPhone({ ...fast, reconnect: always.reconnect, maxResumes: 2 });
        await assert.rejects(run, { code: "WS_CLOSED" });
        assert.equal(always.phone.requests.length, 4, "1 hội thoại + 1 tin + 2 lần gửi lại");
    });

    test(`[${name}] syncMessagesFromPhone: Zalo từ chối / điện thoại từ chối -> không gửi lại`, async (t) => {
        const refused = await connect(t, sdk, { onRequest: () => ({ ack: { err: 211 } }) });
        const options = { ...fast, reconnect: () => assert.fail("không được nối lại") };
        await assert.rejects(refused.api.syncMessagesFromPhone(options), { code: 211 });
        const rejected = await connect(t, sdk, {
            onRequest: (n, { control, data }) => {
                setTimeout(() => control("transfer_status", { syncId: data.syncId, status: 6 }), 20);
                return { ack: {} };
            },
        });
        await assert.rejects(rejected.api.syncMessagesFromPhone(options), {
            code: sdk.SyncDeviceStatus.UserReject,
            message: /rejected on the phone/,
        });
        assert.equal(rejected.phone.requests.length, 1);
    });

    test(`[${name}] syncMessagesFromPhone: dừng êm giữ phần đã nhận, huỷ ngay thì báo điện thoại`, async (t) => {
        const soft = await connect(t, sdk);
        let batches = 0;
        const partial = await soft.api.syncMessagesFromPhone({
            ...fast,
            onBatch: () => (batches += 1),
            waitIfPaused: async () => batches >= 1,
        });
        assert.equal(batches, 1);
        assert.equal(partial.conversations.length, 65);
        assert.equal(soft.phone.requests.length, 2);

        const controller = new AbortController();
        const hard = await connect(t, sdk, { onRequest: () => ({ ack: {} }) }); // điện thoại im lặng
        const run = hard.api.syncMessagesFromPhone({
            ...fast,
            signal: controller.signal,
            onProgress: ({ type }) => type === "request_accepted" && controller.abort(),
        });
        await assert.rejects(run, { code: sdk.SyncErrorCode.Cancelled });
        assert.equal(hard.phone.commands.at(-1).cmd, 591);
        assert.equal(hard.phone.commands.at(-1).data.reason, 0);
    });

    test(`[${name}] syncMessagesFromPhone: chỉ lấy danh sách; id không giải được là null; tag và trích dẫn`, async (t) => {
        const listOnly = await connect(t, sdk);
        const list = await listOnly.api.syncMessagesFromPhone({ ...fast, messages: false });
        assert.equal(list.conversations.length, 65);
        assert.equal(listOnly.phone.requests.length, 1);

        const meta = {
            mentions: [
                { uid: "-1", pos: 0, len: 4, type: 1 },
                { uid: "m1", pos: 5, len: 2, type: 0 },
            ],
            quote: { ownerId: "lạ", ts: 1, globalMsgId: "7", msg: "cũ" },
        };
        const { api, asked } = await connect(t, sdk, {
            conversations: [
                { convId: "g", convType: 2, lastTs: 1 },
                { convId: "mất", convType: 1, lastTs: 2 },
            ],
            messages: { "group/g": [{ senderId: "s1", globalId: "1", timestamp: 1, content: "@All @An", meta }] },
            decrypt: () => ({ g: "g1", s1: "u1", m1: "u2" }),
        });
        const { conversations } = await api.syncMessagesFromPhone(fast);
        assert.equal(conversations[0].threadId, null);
        const [message] = conversations[1].messages;
        assert.equal(message.uidFrom, "u1");
        assert.deepEqual(
            message.meta.mentions.map(({ uid }) => uid),
            ["-1", "u2"],
        );
        assert.equal(message.meta.quote.ownerId, "lạ", "không giải được thì giữ id gốc");
        assert.ok(!asked.flat().includes("-1"));
    });

    test(`[${name}] syncMessagesFromPhone: listener chưa chạy -> báo chưa kết nối`, async (t) => {
        const phone = await startPhone({ conversations: [] });
        t.after(() => phone.close());
        const { api } = createApi(sdk, { fetch: phone.fetch, wsUrl: phone.url });
        await assert.rejects(api.syncMessagesFromPhone(), { name: "ZaloSyncError", code: "WS_CLOSED" });
        assert.equal(api.listener.listenerCount("connected"), 0);
    });
}
