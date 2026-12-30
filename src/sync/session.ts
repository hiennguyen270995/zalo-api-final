// Chuyển từ zca-js 2.4.0 src/sync/session (MIT License, Copyright (c) 2024 - 2025 RFS-ADRENO, truong9c2208, JustKemForFun),
// thêm: báo ngay khi kết nối đóng, dừng giữa chừng (signal), giữ phản hồi khi Zalo từ chối.
import crypto from "node:crypto";
import { SyncErrorCode, ZaloSyncError } from "../Errors/ZaloSyncError.js";
import type { SyncChannel, SyncEvent } from "./channel.js";
import type { SyncHttp } from "./types.js";
import type { KeyPair, ZProto } from "./zproto.js";
import { zstdDecompress } from "./zstd.js";

/** Trạng thái của điện thoại khi nhận yêu cầu đồng bộ */
export enum SyncDeviceStatus {
    Active = 1,
    Idle = 2,
    /** Điện thoại đang hiện hộp xác nhận cho người dùng */
    WaitingConfirm = 3,
    Confirmed = 4,
    /** Đã xác nhận khóa này trước đó, không hỏi lại */
    BypassConfirmed = 5,
    UserReject = 6,
    UserCancel = 7,
    Busy = 8,
    LowStorage = 9,
    Logout = 10,
}

export enum SyncTaskPriority {
    High = 0,
    Low = 2,
}

enum BatchType {
    Message = 1,
    /** Chứa khóa phiên cần để giải mã các đợt `Message` của cùng yêu cầu */
    MetadataEmbedded = 2,
}

enum DisposeReason {
    UserCancel = 0,
    Success = 1,
    Error = 2,
}

const SYNC_TYPE_FULL = 0;
const TARGET_MOBILE = 0;
const CMD_REQUEST_SYNC = 590;
const CMD_DISPOSE_SESSION = 591;
const CMD_WAKE_UP = 592;
const BATCH_SIZE = 2000;

const DEVICE_ERRORS: Partial<Record<SyncDeviceStatus, string>> = {
    [SyncDeviceStatus.UserReject]: "The sync request was rejected on the phone",
    [SyncDeviceStatus.UserCancel]: "The sync was cancelled on the phone",
    [SyncDeviceStatus.Busy]: "The phone is busy syncing with another device",
    [SyncDeviceStatus.LowStorage]: "The phone does not have enough storage to sync",
    [SyncDeviceStatus.Logout]: "The phone is logged out",
};

export type SyncQuery = { partition: string; from: number; to: number; limit: number };

export type SyncRequest = { type: "conversation" | "message"; priority: SyncTaskPriority; queries: SyncQuery[] };

export type SyncPartitionError = { partition: string; code: number };

export type SyncSessionSettings = SyncRequest & {
    /** Số thứ tự yêu cầu trong lần đồng bộ */
    index: number;
    deviceName: string;
    confirmTimeout: number;
    batchTimeout: number;
    signal?: AbortSignal | null;
    onDeviceStatus?: (status: SyncDeviceStatus) => void;
    /** Zalo đã nhận yêu cầu */
    onAccepted?: () => void;
};

type Batch = {
    idx: number;
    isLast?: boolean;
    err?: number;
    errorCode?: number;
    msgUrl?: string;
    batchType?: BatchType;
    scopes?: { partition: string }[];
};

const ALPHANUMERIC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function randomAlphanumeric(length: number) {
    return Array.from(crypto.randomBytes(length), (byte) => ALPHANUMERIC[byte % ALPHANUMERIC.length]).join("");
}

const toBase64 = (data: Uint8Array) => Buffer.from(data).toString("base64");

export const cancelledError = () => new ZaloSyncError("Sync cancelled by user", SyncErrorCode.Cancelled);

/** File đồng bộ là danh sách `[độ dài uint32 little endian][khối mã hóa]` */
function splitChunks(file: Uint8Array) {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const chunks: Uint8Array[] = [];
    let offset = 0;
    while (offset + 4 <= file.byteLength) {
        const length = view.getUint32(offset, true);
        offset += 4;
        if (offset + length > file.byteLength) throw new ZaloSyncError("Malformed sync data: truncated chunk");
        chunks.push(file.subarray(offset, offset + length));
        offset += length;
    }
    return chunks;
}

async function download(http: SyncHttp, url: string) {
    const response = await http.request(url, { method: "GET" }, true);
    if (!response.ok) throw new ZaloSyncError(`Failed to download sync data: ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
}

/** Gửi yêu cầu rồi gom đủ các đợt mà điện thoại tải lên */
async function collectBatches(
    channel: SyncChannel,
    zproto: ZProto,
    identityKey: KeyPair,
    settings: SyncSessionSettings,
) {
    const { signal } = settings;
    if (signal?.aborted) throw cancelledError();

    const syncId = randomAlphanumeric(32);
    const ephemeralKey = zproto.generateKeyPair();
    const batches = new Map<number, Batch>();
    let totalBatches = -1;

    let finish!: () => void;
    let fail!: (error: ZaloSyncError) => void;
    const finished = new Promise<void>((resolve, reject) => {
        finish = resolve;
        fail = reject;
    });
    finished.catch(() => {}); // lỗi được xử lý ở `await finished` bên dưới

    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = (ms: number, message: string) => {
        clearTimeout(timer);
        timer = setTimeout(() => fail(new ZaloSyncError(message)), ms);
    };

    let wakeUpSent = false;
    const onDeviceStatus = (status: SyncDeviceStatus) => {
        settings.onDeviceStatus?.(status);
        const deviceError = DEVICE_ERRORS[status];
        if (deviceError) return fail(new ZaloSyncError(deviceError, status));
        if (status === SyncDeviceStatus.WaitingConfirm) {
            arm(settings.confirmTimeout, "The sync request was not confirmed on the phone in time");
        } else if (status === SyncDeviceStatus.Idle) {
            // ứng dụng đang chạy nền, nhờ Zalo đánh thức
            arm(settings.confirmTimeout, "The phone did not come back online in time");
            if (!wakeUpSent) {
                wakeUpSent = true;
                channel.sendRequest(CMD_WAKE_UP, 0, { syncId, toDevice: TARGET_MOBILE }, 3000).catch(() => {});
            }
        } else {
            arm(settings.batchTimeout, "The phone stopped sending sync data");
        }
    };

    const onEvent = ({ act, data }: SyncEvent) => {
        if (data.syncId !== syncId) return;
        if (act === "transfer_status") return onDeviceStatus(Number(data.status));
        if (act !== "upload_batch" && act !== "transfer_error") return;
        const batch = data as unknown as Batch;
        if (typeof batch.idx !== "number") return;
        if (act === "transfer_error") batch.err = Number(batch.errorCode ?? batch.err ?? -1);
        batches.set(batch.idx, batch);
        if (batch.isLast) totalBatches = batch.idx + 1;
        if (batches.size === totalBatches) finish();
        else arm(settings.batchTimeout, "The phone stopped sending sync data");
    };

    let reason = DisposeReason.Error;
    // Kết nối đóng khi đang chờ điện thoại: sự kiện của phiên này không về kết nối mới, nên báo ngay thay vì chờ hết giờ
    const onConnectionClosed = () =>
        fail(
            new ZaloSyncError(
                "Kết nối Zalo bị đóng khi đang chờ điện thoại gửi dữ liệu",
                SyncErrorCode.ConnectionClosed,
            ),
        );
    const onAbort = () => {
        reason = DisposeReason.UserCancel;
        fail(cancelledError());
    };

    channel.on("sync_event", onEvent);
    channel.on("connection_closed", onConnectionClosed);
    signal?.addEventListener("abort", onAbort, { once: true });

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
        const ackCode = ack.code || Number(ack.data?.err ?? 0);
        if (ackCode !== 0) {
            const refused = new ZaloSyncError(`Zalo refused the sync request: ${ack.message || ackCode}`, ackCode);
            refused.ack = ack;
            throw refused;
        }
        settings.onAccepted?.();
        // điện thoại trả lời trạng thái trước; im lặng nghĩa là nhiều khả năng đang offline
        arm(settings.confirmTimeout, "The phone did not answer the sync request, make sure it is online");
        await finished;
        reason = DisposeReason.Success;
    } finally {
        clearTimeout(timer);
        channel.off("sync_event", onEvent);
        channel.off("connection_closed", onConnectionClosed);
        signal?.removeEventListener("abort", onAbort);
        // luôn đóng phiên trên điện thoại trước khi trả về, để lần thử ngay sau đó không gặp SyncDeviceStatus.Busy
        await channel
            .sendRequest(CMD_DISPOSE_SESSION, 0, { syncId, toDevice: TARGET_MOBILE, reason }, 3000)
            .catch(() => {});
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
export async function runSyncSession(
    http: SyncHttp,
    channel: SyncChannel,
    zproto: ZProto,
    identityKey: KeyPair,
    settings: SyncSessionSettings,
): Promise<{ chunks: Uint8Array[]; errors: SyncPartitionError[] }> {
    const { ephemeralKey, batches } = await collectBatches(channel, zproto, identityKey, settings);

    const errors: SyncPartitionError[] = [];
    const usable: { metadata: boolean; url: string }[] = [];
    for (const batch of batches) {
        // err có thể là số hoặc chuỗi số; thiếu err thì coi là lỗi
        if (batch.err != null && Number(batch.err) === 0 && batch.msgUrl) {
            usable.push({ metadata: Number(batch.batchType) === BatchType.MetadataEmbedded, url: batch.msgUrl });
            continue;
        }
        for (const scope of batch.scopes ?? [])
            errors.push({ partition: scope.partition, code: Number(batch.err ?? -1) });
    }

    const files = await Promise.all(
        usable.map(async ({ metadata, url }) => ({ metadata, chunks: splitChunks(await download(http, url)) })),
    );
    const plaintexts: Uint8Array[] = [];

    // đợt metadata trước: chúng thiết lập khóa phiên cho các đợt còn lại
    let sessionRecord: Uint8Array | null = null;
    for (const { chunks } of files.filter((file) => file.metadata)) {
        for (const chunk of chunks) {
            const decrypted = zproto.decryptMetadata(chunk, identityKey, ephemeralKey.privateKey);
            sessionRecord = decrypted.sessionRecord;
            if (decrypted.plaintext.length > 0) plaintexts.push(decrypted.plaintext);
        }
    }
    for (const { chunks } of files.filter((file) => !file.metadata)) {
        if (!sessionRecord) throw new ZaloSyncError("The phone did not send the keys to decrypt the sync data");
        for (const chunk of chunks) plaintexts.push(zproto.decryptMessage(chunk, sessionRecord).plaintext);
    }

    return { chunks: plaintexts.map((plaintext) => zstdDecompress(plaintext)), errors };
}
