'use strict';

var crypto = require('node:crypto');
var ZaloSyncError = require('../Errors/ZaloSyncError.cjs');
var zstd = require('./zstd.cjs');

// Chuyển từ zca-js 2.4.0 src/sync/session (MIT License, Copyright (c) 2024 - 2025 RFS-ADRENO, truong9c2208, JustKemForFun),
// thêm: báo ngay khi kết nối đóng, dừng giữa chừng (signal), giữ phản hồi khi Zalo từ chối.
/** Trạng thái của điện thoại khi nhận yêu cầu đồng bộ */
exports.SyncDeviceStatus = void 0;
(function (SyncDeviceStatus) {
    SyncDeviceStatus[SyncDeviceStatus["Active"] = 1] = "Active";
    SyncDeviceStatus[SyncDeviceStatus["Idle"] = 2] = "Idle";
    /** Điện thoại đang hiện hộp xác nhận cho người dùng */
    SyncDeviceStatus[SyncDeviceStatus["WaitingConfirm"] = 3] = "WaitingConfirm";
    SyncDeviceStatus[SyncDeviceStatus["Confirmed"] = 4] = "Confirmed";
    /** Đã xác nhận khóa này trước đó, không hỏi lại */
    SyncDeviceStatus[SyncDeviceStatus["BypassConfirmed"] = 5] = "BypassConfirmed";
    SyncDeviceStatus[SyncDeviceStatus["UserReject"] = 6] = "UserReject";
    SyncDeviceStatus[SyncDeviceStatus["UserCancel"] = 7] = "UserCancel";
    SyncDeviceStatus[SyncDeviceStatus["Busy"] = 8] = "Busy";
    SyncDeviceStatus[SyncDeviceStatus["LowStorage"] = 9] = "LowStorage";
    SyncDeviceStatus[SyncDeviceStatus["Logout"] = 10] = "Logout";
})(exports.SyncDeviceStatus || (exports.SyncDeviceStatus = {}));
exports.SyncTaskPriority = void 0;
(function (SyncTaskPriority) {
    SyncTaskPriority[SyncTaskPriority["High"] = 0] = "High";
    SyncTaskPriority[SyncTaskPriority["Low"] = 2] = "Low";
})(exports.SyncTaskPriority || (exports.SyncTaskPriority = {}));
var BatchType;
(function (BatchType) {
    BatchType[BatchType["Message"] = 1] = "Message";
    /** Chứa khóa phiên cần để giải mã các đợt `Message` của cùng yêu cầu */
    BatchType[BatchType["MetadataEmbedded"] = 2] = "MetadataEmbedded";
})(BatchType || (BatchType = {}));
var DisposeReason;
(function (DisposeReason) {
    DisposeReason[DisposeReason["UserCancel"] = 0] = "UserCancel";
    DisposeReason[DisposeReason["Success"] = 1] = "Success";
    DisposeReason[DisposeReason["Error"] = 2] = "Error";
})(DisposeReason || (DisposeReason = {}));
const SYNC_TYPE_FULL = 0;
const TARGET_MOBILE = 0;
const CMD_REQUEST_SYNC = 590;
const CMD_DISPOSE_SESSION = 591;
const CMD_WAKE_UP = 592;
const BATCH_SIZE = 2000;
const DEVICE_ERRORS = {
    [exports.SyncDeviceStatus.UserReject]: "The sync request was rejected on the phone",
    [exports.SyncDeviceStatus.UserCancel]: "The sync was cancelled on the phone",
    [exports.SyncDeviceStatus.Busy]: "The phone is busy syncing with another device",
    [exports.SyncDeviceStatus.LowStorage]: "The phone does not have enough storage to sync",
    [exports.SyncDeviceStatus.Logout]: "The phone is logged out",
};
const ALPHANUMERIC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function randomAlphanumeric(length) {
    return Array.from(crypto.randomBytes(length), (byte) => ALPHANUMERIC[byte % ALPHANUMERIC.length]).join("");
}
const toBase64 = (data) => Buffer.from(data).toString("base64");
const cancelledError = () => new ZaloSyncError.ZaloSyncError("Sync cancelled by user", ZaloSyncError.SyncErrorCode.Cancelled);
/** File đồng bộ là danh sách `[độ dài uint32 little endian][khối mã hóa]` */
function splitChunks(file) {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const chunks = [];
    let offset = 0;
    while (offset + 4 <= file.byteLength) {
        const length = view.getUint32(offset, true);
        offset += 4;
        if (offset + length > file.byteLength)
            throw new ZaloSyncError.ZaloSyncError("Malformed sync data: truncated chunk");
        chunks.push(file.subarray(offset, offset + length));
        offset += length;
    }
    return chunks;
}
async function download(http, url) {
    const response = await http.request(url, { method: "GET" }, true);
    if (!response.ok)
        throw new ZaloSyncError.ZaloSyncError(`Failed to download sync data: ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
}
/** Gửi yêu cầu rồi gom đủ các đợt mà điện thoại tải lên */
async function collectBatches(channel, zproto, identityKey, settings) {
    var _a, _b, _c;
    const { signal } = settings;
    if (signal === null || signal === void 0 ? void 0 : signal.aborted)
        throw cancelledError();
    const syncId = randomAlphanumeric(32);
    const ephemeralKey = zproto.generateKeyPair();
    const batches = new Map();
    let totalBatches = -1;
    let finish;
    let fail;
    const finished = new Promise((resolve, reject) => {
        finish = resolve;
        fail = reject;
    });
    finished.catch(() => { }); // lỗi được xử lý ở `await finished` bên dưới
    let timer;
    const arm = (ms, message) => {
        clearTimeout(timer);
        timer = setTimeout(() => fail(new ZaloSyncError.ZaloSyncError(message)), ms);
    };
    let wakeUpSent = false;
    const onDeviceStatus = (status) => {
        var _a;
        (_a = settings.onDeviceStatus) === null || _a === void 0 ? void 0 : _a.call(settings, status);
        const deviceError = DEVICE_ERRORS[status];
        if (deviceError)
            return fail(new ZaloSyncError.ZaloSyncError(deviceError, status));
        if (status === exports.SyncDeviceStatus.WaitingConfirm) {
            arm(settings.confirmTimeout, "The sync request was not confirmed on the phone in time");
        }
        else if (status === exports.SyncDeviceStatus.Idle) {
            // ứng dụng đang chạy nền, nhờ Zalo đánh thức
            arm(settings.confirmTimeout, "The phone did not come back online in time");
            if (!wakeUpSent) {
                wakeUpSent = true;
                channel.sendRequest(CMD_WAKE_UP, 0, { syncId, toDevice: TARGET_MOBILE }, 3000).catch(() => { });
            }
        }
        else {
            arm(settings.batchTimeout, "The phone stopped sending sync data");
        }
    };
    const onEvent = ({ act, data }) => {
        var _a, _b;
        if (data.syncId !== syncId)
            return;
        if (act === "transfer_status")
            return onDeviceStatus(Number(data.status));
        if (act !== "upload_batch" && act !== "transfer_error")
            return;
        const batch = data;
        if (typeof batch.idx !== "number")
            return;
        if (act === "transfer_error")
            batch.err = Number((_b = (_a = batch.errorCode) !== null && _a !== void 0 ? _a : batch.err) !== null && _b !== void 0 ? _b : -1);
        batches.set(batch.idx, batch);
        if (batch.isLast)
            totalBatches = batch.idx + 1;
        if (batches.size === totalBatches)
            finish();
        else
            arm(settings.batchTimeout, "The phone stopped sending sync data");
    };
    let reason = DisposeReason.Error;
    // Kết nối đóng khi đang chờ điện thoại: sự kiện của phiên này không về kết nối mới, nên báo ngay thay vì chờ hết giờ
    const onConnectionClosed = () => fail(new ZaloSyncError.ZaloSyncError("Kết nối Zalo bị đóng khi đang chờ điện thoại gửi dữ liệu", ZaloSyncError.SyncErrorCode.ConnectionClosed));
    const onAbort = () => {
        reason = DisposeReason.UserCancel;
        fail(cancelledError());
    };
    channel.on("sync_event", onEvent);
    channel.on("connection_closed", onConnectionClosed);
    signal === null || signal === void 0 ? void 0 : signal.addEventListener("abort", onAbort, { once: true });
    try {
        const ack = await channel.sendRequest(CMD_REQUEST_SYNC, 0, {
            syncId,
            syncType: SYNC_TYPE_FULL,
            ek: toBase64(ephemeralKey.publicKey),
            ik: toBase64(identityKey.publicKey),
            toDevice: TARGET_MOBILE,
            tempKey: "",
            deviceName: settings.deviceName,
            req: {
                type: settings.type,
                priority: settings.priority,
                queries: settings.queries,
                batchSize: BATCH_SIZE,
            },
            ver: 1,
            ussidx: settings.index,
        });
        const ackCode = ack.code || Number((_b = (_a = ack.data) === null || _a === void 0 ? void 0 : _a.err) !== null && _b !== void 0 ? _b : 0);
        if (ackCode !== 0) {
            const refused = new ZaloSyncError.ZaloSyncError(`Zalo refused the sync request: ${ack.message || ackCode}`, ackCode);
            refused.ack = ack;
            throw refused;
        }
        (_c = settings.onAccepted) === null || _c === void 0 ? void 0 : _c.call(settings);
        // điện thoại trả lời trạng thái trước; im lặng nghĩa là nhiều khả năng đang offline
        arm(settings.confirmTimeout, "The phone did not answer the sync request, make sure it is online");
        await finished;
        reason = DisposeReason.Success;
    }
    finally {
        clearTimeout(timer);
        channel.off("sync_event", onEvent);
        channel.off("connection_closed", onConnectionClosed);
        signal === null || signal === void 0 ? void 0 : signal.removeEventListener("abort", onAbort);
        // luôn đóng phiên trên điện thoại trước khi trả về, để lần thử ngay sau đó không gặp SyncDeviceStatus.Busy
        await channel
            .sendRequest(CMD_DISPOSE_SESSION, 0, { syncId, toDevice: TARGET_MOBILE, reason }, 3000)
            .catch(() => { });
    }
    return { ephemeralKey, batches: [...batches.values()].sort((a, b) => a.idx - b.idx) };
}
/**
 * Một yêu cầu tới điện thoại: gửi, gom mọi đợt dữ liệu điện thoại tải lên, rồi giải mã.
 *
 * @param identityKey cặp khóa dùng chung cho mọi yêu cầu của một lần đồng bộ
 *
 * @throws {ZaloSyncError} Zalo từ chối, điện thoại từ chối, hết giờ hoặc không giải mã được
 */
async function runSyncSession(http, channel, zproto, identityKey, settings) {
    var _a, _b;
    const { ephemeralKey, batches } = await collectBatches(channel, zproto, identityKey, settings);
    const errors = [];
    const usable = [];
    for (const batch of batches) {
        // err có thể là số hoặc chuỗi số; thiếu err thì coi là lỗi
        if (batch.err != null && Number(batch.err) === 0 && batch.msgUrl) {
            usable.push({ metadata: Number(batch.batchType) === BatchType.MetadataEmbedded, url: batch.msgUrl });
            continue;
        }
        for (const scope of (_a = batch.scopes) !== null && _a !== void 0 ? _a : [])
            errors.push({ partition: scope.partition, code: Number((_b = batch.err) !== null && _b !== void 0 ? _b : -1) });
    }
    const files = await Promise.all(usable.map(async ({ metadata, url }) => ({ metadata, chunks: splitChunks(await download(http, url)) })));
    const plaintexts = [];
    // đợt metadata trước: chúng thiết lập khóa phiên cho các đợt còn lại
    let sessionRecord = null;
    for (const { chunks } of files.filter((file) => file.metadata)) {
        for (const chunk of chunks) {
            const decrypted = zproto.decryptMetadata(chunk, identityKey, ephemeralKey.privateKey);
            sessionRecord = decrypted.sessionRecord;
            if (decrypted.plaintext.length > 0)
                plaintexts.push(decrypted.plaintext);
        }
    }
    for (const { chunks } of files.filter((file) => !file.metadata)) {
        if (!sessionRecord)
            throw new ZaloSyncError.ZaloSyncError("The phone did not send the keys to decrypt the sync data");
        for (const chunk of chunks)
            plaintexts.push(zproto.decryptMessage(chunk, sessionRecord).plaintext);
    }
    return { chunks: plaintexts.map((plaintext) => zstd.zstdDecompress(plaintext)), errors };
}

exports.cancelledError = cancelledError;
exports.runSyncSession = runSyncSession;
