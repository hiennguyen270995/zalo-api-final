import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { SyncDeviceStatus, runSyncSession } from "../../dist/sync/session.js";
import { zstdStore } from "./syncData.mjs";

const bytes = (text) => new Uint8Array(Buffer.from(text));
const text = (data) => Buffer.from(data).toString();
const chunk = (data) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length);
    return Buffer.concat([size, data]);
};
const packed = (...texts) => Buffer.concat(texts.map((value) => chunk(zstdStore(Buffer.from(value)))));

const key = { publicKey: bytes("pub"), privateKey: bytes("priv") };
const zproto = {
    generateKeyPair: () => key,
    decryptMetadata: (data) => ({ plaintext: data, sessionRecord: bytes("record") }),
    decryptMessage: (data, record) => {
        assert.equal(text(record), "record");
        return { plaintext: data };
    },
};

/** phone(emit, data): kịch bản của điện thoại sau khi Zalo nhận yêu cầu */
function run(phone, { files = {}, ack = { code: 0, message: "", data: {} }, ...settings } = {}) {
    const channel = new EventEmitter();
    const sent = [];
    const progress = [];
    channel.sendRequest = async (cmd, subCmd, data) => {
        sent.push({ cmd, data });
        if (cmd !== 590) return { code: 0, data: {} };
        const emit = (act, body) => channel.emit("sync_event", { act, data: { syncId: data.syncId, ...body } });
        if (!ack.code) setImmediate(() => phone(emit, channel));
        return ack;
    };
    const http = {
        request: async (url, options, raw) => {
            assert.equal(raw, true, "file dữ liệu tải không kèm cookie Zalo");
            return url in files ? new Response(files[url]) : new Response("", { status: 403 });
        },
    };
    const result = runSyncSession(http, channel, zproto, key, {
        type: "message",
        priority: 2,
        queries: [],
        index: 4,
        deviceName: "máy test",
        confirmTimeout: 1000,
        batchTimeout: 1000,
        onDeviceStatus: (status) => progress.push(status),
        onAccepted: () => progress.push("accepted"),
        ...settings,
    });
    const disposed = () => sent.filter(({ cmd }) => cmd === 591).map(({ data }) => data.reason);
    return { result, sent, progress, channel, disposed };
}
const status = (value) => (emit) => emit("transfer_status", { status: value });

test("phiên đồng bộ: gom đợt sai thứ tự, giải mã đợt khóa trước, báo phần lỗi, đóng phiên", async () => {
    const session = run(
        (emit) => {
            emit("transfer_status", { status: SyncDeviceStatus.WaitingConfirm });
            emit("transfer_status", { status: SyncDeviceStatus.Confirmed });
            emit("upload_batch", { syncId: "phiên khác", idx: 0, isLast: true });
            emit("upload_batch", { idx: 3, isLast: true, err: 0, batchType: 1, msgUrl: "https://f/3" });
            emit("upload_batch", { idx: 1, err: 0, batchType: 1, msgUrl: "https://f/1" });
            emit("transfer_error", { idx: 2, errorCode: 7, scopes: [{ partition: "group/x" }] });
            emit("upload_batch", { idx: 0, err: 0, batchType: 2, msgUrl: "https://f/0" });
        },
        { files: { "https://f/0": packed("khóa"), "https://f/1": packed("a", "b"), "https://f/3": packed("c") } },
    );
    const { chunks, errors } = await session.result;
    assert.deepEqual(chunks.map(text), ["khóa", "a", "b", "c"]);
    assert.deepEqual(errors, [{ partition: "group/x", code: 7 }]);
    assert.deepEqual(session.progress, ["accepted", 3, 4]);
    assert.deepEqual(session.disposed(), [1]);
    const request = session.sent[0].data;
    assert.equal(request.syncId.length, 32);
    assert.equal(request.ik, Buffer.from("pub").toString("base64"));
    assert.equal(request.ussidx, 4);
    assert.deepEqual(request.req, { type: "message", priority: 2, queries: [], batchSize: 2000 });
    assert.equal(session.channel.listenerCount("sync_event"), 0);
    assert.equal(session.channel.listenerCount("connection_closed"), 0);
});

for (const [name, value, message] of [
    ["từ chối", SyncDeviceStatus.UserReject, /rejected on the phone/],
    ["huỷ", SyncDeviceStatus.UserCancel, /cancelled on the phone/],
    ["bận", SyncDeviceStatus.Busy, /busy/],
    ["hết dung lượng", SyncDeviceStatus.LowStorage, /storage/],
    ["đã đăng xuất", SyncDeviceStatus.Logout, /logged out/],
]) {
    test(`phiên đồng bộ: điện thoại ${name} -> lỗi kèm mã trạng thái, vẫn đóng phiên`, async () => {
        const session = run(status(value));
        await assert.rejects(session.result, { name: "ZaloSyncError", code: value, message });
        assert.deepEqual(session.disposed(), [2]);
    });
}

test("phiên đồng bộ: điện thoại im lặng / không xác nhận / chạy nền / ngừng gửi -> hết giờ đúng lý do", async () => {
    await assert.rejects(run(() => {}, { confirmTimeout: 20 }).result, /did not answer/);
    const waiting = status(SyncDeviceStatus.WaitingConfirm);
    await assert.rejects(run(waiting, { confirmTimeout: 20 }).result, /not confirmed/);
    const idle = run(
        (emit) => {
            status(SyncDeviceStatus.Idle)(emit);
            status(SyncDeviceStatus.Idle)(emit);
        },
        { confirmTimeout: 20 },
    );
    await assert.rejects(idle.result, /did not come back online/);
    assert.equal(idle.sent.filter(({ cmd }) => cmd === 592).length, 1, "chỉ đánh thức một lần");
    const stopped = run((emit) => emit("upload_batch", { idx: 0, err: 0, msgUrl: "https://f/0" }), {
        batchTimeout: 20,
    });
    await assert.rejects(stopped.result, /stopped sending/);
});

test("phiên đồng bộ: Zalo từ chối yêu cầu -> giữ mã và phản hồi", async () => {
    const ack = { code: 211, message: "", data: {}, raw: { error_message: "Sync session existed" } };
    await assert.rejects(run(() => {}, { ack }).result, (error) => {
        assert.equal(error.message, "Zalo refused the sync request: 211");
        assert.equal(error.code, 211);
        assert.equal(error.ack, ack);
        return true;
    });
    const inner = { code: 0, message: "", data: { err: 9 } };
    await assert.rejects(run(() => {}, { ack: inner, confirmTimeout: 50 }).result, { code: 9 });
});

test("phiên đồng bộ: kết nối đóng khi đang chờ -> báo ngay, không chờ hết giờ", async () => {
    const session = run((emit, channel) => channel.emit("connection_closed"));
    await assert.rejects(session.result, { code: "WS_CLOSED" });
});

test("phiên đồng bộ: người gọi dừng -> báo điện thoại là người dùng huỷ; đã dừng từ trước thì không gửi gì", async () => {
    const controller = new AbortController();
    const session = run(() => controller.abort(), { signal: controller.signal });
    await assert.rejects(session.result, { code: "SYNC_CANCELLED" });
    assert.deepEqual(session.disposed(), [0]);
    const late = run(() => {}, { signal: controller.signal });
    await assert.rejects(late.result, { code: "SYNC_CANCELLED" });
    assert.equal(late.sent.length, 0);
});

test("phiên đồng bộ: dữ liệu hỏng -> lỗi rõ lý do", async () => {
    const batch = (body) => (emit) =>
        emit("upload_batch", { idx: 0, isLast: true, err: 0, msgUrl: "https://f/0", ...body });
    await assert.rejects(run(batch({ batchType: 2 })).result, /Failed to download sync data: 403/);
    const files = { "https://f/0": packed("a") };
    await assert.rejects(run(batch({ batchType: 1 }), { files }).result, /did not send the keys/);
    const cut = { "https://f/0": packed("a").subarray(0, -1) };
    await assert.rejects(run(batch({ batchType: 2 }), { files: cut }).result, /truncated chunk/);
});
