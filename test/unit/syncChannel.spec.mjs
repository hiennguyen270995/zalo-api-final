import assert from "node:assert/strict";
import crypto from "node:crypto";
import { setImmediate as nextTick } from "node:timers/promises";
import test from "node:test";
import zlib from "node:zlib";
import { createSyncChannel, decodeSyncData } from "../../dist/sync/channel.js";
import { controlFrame, fakeListener, frame, openSocket, syncControl } from "./fakeListener.mjs";

const silent = { warn() {} };

test("kênh đồng bộ: gửi qua websocket của listener, nhận trả lời theo reqId, gỡ bộ nghe khi đóng", async () => {
    const listener = fakeListener();
    const channel = createSyncChannel(listener, silent);
    const first = channel.sendRequest(590, 0, { syncId: "s1" });
    const second = channel.sendRequest(590, 0, { syncId: "s2" });
    assert.deepEqual(listener.sent[0], {
        payload: { version: 1, cmd: 590, subCmd: 0, data: { data: { syncId: "s1" }, reqId: "req_5" } },
        requireId: false,
    });
    // trả lời ngược thứ tự
    listener.ws.emit("message", frame(590, { reqId: "req_6", error_code: 0, n: 2 }));
    listener.ws.emit("message", frame(590, { reqId: "req_5", error_code: 0, n: 1 }));
    assert.equal((await first).data.n, 1);
    assert.equal((await second).data.n, 2);
    channel.close();
    assert.equal(listener.ws.listenerCount("message"), 0);
    assert.equal(listener.ws.listenerCount("close"), 0);
    assert.equal(listener.listenerCount("connected"), 0);
});

test("kênh đồng bộ: Zalo từ chối thì trả mã kèm toàn bộ phản hồi", async () => {
    const listener = fakeListener();
    const channel = createSyncChannel(listener, silent);
    const pending = channel.sendRequest(590, 0, {});
    listener.ws.emit("message", frame(590, { reqId: "req_5", error_code: 211, error_message: "", extra: "busy" }));
    const reply = await pending;
    assert.equal(reply.code, 211);
    assert.equal(reply.raw.extra, "busy");
    channel.close();
});

test("kênh đồng bộ: chỉ nhận sự kiện transfer_sync2, vẫn nghe sau khi listener kết nối lại", async () => {
    const listener = fakeListener();
    const channel = createSyncChannel(listener, silent);
    const events = [];
    channel.on("sync_event", (event) => events.push(event));
    const other = { act_type: "file_done", act: "x", data: {} };
    const oldSocket = listener.ws;
    oldSocket.emit("message", controlFrame(other, syncControl("transfer_status", { syncId: "s1", status: 3 })));
    listener.ws = openSocket();
    listener.emit("connected");
    assert.equal(oldSocket.listenerCount("message"), 0);
    listener.ws.emit("message", controlFrame(syncControl("upload_batch", { syncId: "s1", idx: 0 })));
    await nextTick();
    assert.deepEqual(events, [
        { act: "transfer_status", data: { syncId: "s1", status: 3 } },
        { act: "upload_batch", data: { syncId: "s1", idx: 0 } },
    ]);
    channel.close();
});

test("kênh đồng bộ: kết nối đóng thì từ chối yêu cầu đang chờ và báo ngay", async () => {
    const listener = fakeListener();
    const channel = createSyncChannel(listener, silent);
    let closed = 0;
    channel.on("connection_closed", () => (closed += 1));
    const pending = channel.sendRequest(591, 0, {});
    listener.ws.emit("close");
    await assert.rejects(pending, { name: "ZaloSyncError", code: "WS_CLOSED", message: /bị đóng.*cmd 591/ });
    assert.equal(closed, 1);
    listener.ws = null;
    await assert.rejects(channel.sendRequest(590, 0, {}), { code: "WS_CLOSED" });
    channel.close();
});

test("kênh đồng bộ: hết giờ chờ trả lời; khung hỏng chỉ ghi log", async () => {
    const listener = fakeListener();
    const warnings = [];
    const channel = createSyncChannel(listener, { warn: (...args) => warnings.push(args) });
    const keepAlive = setTimeout(() => {}, 1000);
    const pending = channel.sendRequest(590, 0, {}, 10);
    listener.ws.emit("message", Buffer.from([1, 0x59, 2, 0, 0x7b]));
    listener.ws.emit("message", Buffer.from([1]));
    await assert.rejects(pending, { message: "Request timed out (cmd 590)", code: null });
    clearTimeout(keepAlive);
    assert.equal(warnings.length, 1);
    channel.close();
});

test("giải mã sự kiện: AES-GCM với zlib / gzip / deflate thô, và chỉ nén", async () => {
    const key = Buffer.alloc(32, 7);
    const iv = Buffer.alloc(16, 1);
    const aad = Buffer.alloc(16, 2);
    const value = { data: { controls: [], name: "điện thoại" } };
    const payload = Buffer.from(JSON.stringify(value));
    const encrypt = (plain) => {
        const cipher = crypto.createCipheriv("aes-256-gcm", key, iv).setAAD(aad);
        const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
        return encodeURIComponent(Buffer.concat([iv, aad, body]).toString("base64"));
    };
    for (const compress of [zlib.deflateSync, zlib.gzipSync, zlib.deflateRawSync]) {
        const data = encrypt(compress(payload));
        assert.deepEqual(await decodeSyncData({ data, encrypt: 2 }, key.toString("base64")), value);
    }
    assert.deepEqual(await decodeSyncData({ data: encrypt(payload), encrypt: 3 }, key.toString("base64")), value);
    assert.deepEqual(await decodeSyncData({ data: zlib.gzipSync(payload).toString("base64"), encrypt: 1 }), value);
    await assert.rejects(decodeSyncData({ data: encrypt(payload), encrypt: 2 }), /missing cipher key/);
});
