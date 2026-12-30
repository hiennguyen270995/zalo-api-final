import EventEmitter from "events";
import crypto from "node:crypto";
import zlib from "node:zlib";
import type WebSocket from "ws";
import type { Listener } from "../apis/listen.js";
import { SyncErrorCode, ZaloSyncError } from "../Errors/ZaloSyncError.js";
import type { SyncHttp } from "./types.js";

const WS_OPEN = 1;
const CMD_CONTROL = 601;

export type SyncReply = {
    code: number;
    message: string;
    data: Record<string, unknown>;
    /** Cả phản hồi đã giải mã, để ghi log khi Zalo từ chối */
    raw: unknown;
};

export type SyncEvent = { act: string; data: Record<string, unknown> };

export type SyncChannelEvents = {
    sync_event: [event: SyncEvent];
    connection_closed: [];
};

export type SyncChannel = {
    sendRequest(cmd: number, subCmd: number, data: Record<string, unknown>, timeout?: number): Promise<SyncReply>;
    on<K extends keyof SyncChannelEvents>(event: K, handler: (...args: SyncChannelEvents[K]) => void): void;
    off<K extends keyof SyncChannelEvents>(event: K, handler: (...args: SyncChannelEvents[K]) => void): void;
    close(): void;
};

/** Phần nội bộ của Listener mà kênh đồng bộ cần (websocket đang mở, khóa giải mã, bộ đếm mã yêu cầu) */
type ListenerInternals = { ws: WebSocket | null; cipherKey?: string; id: number };

type PendingRequest = {
    cmd: number;
    resolve: (reply: SyncReply) => void;
    reject: (error: ZaloSyncError) => void;
    timer: ReturnType<typeof setTimeout>;
};

// Dữ liệu JSON từ Zalo, chưa biết cấu trúc
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/**
 * Như decodeEventData trong utils nhưng đọc bằng JSON thường: id của giao thức đồng bộ đều là chuỗi, không cần JSONBig.
 */
export async function decodeSyncData(parsed: Json, cipherKey?: string): Promise<Json> {
    if (typeof parsed.data !== "string" || typeof parsed.encrypt !== "number") return null;
    const encryptType = parsed.encrypt;
    if (encryptType === 0) return JSON.parse(parsed.data);

    let buffer = Buffer.from(encryptType === 1 ? parsed.data : decodeURIComponent(parsed.data), "base64");
    if (encryptType !== 1) {
        if (!cipherKey || buffer.length < 48) throw new ZaloSyncError("Invalid data length or missing cipher key");
        const algorithm = {
            name: "AES-GCM",
            iv: buffer.subarray(0, 16),
            tagLength: 128,
            additionalData: buffer.subarray(16, 32),
        };
        const key = await crypto.subtle.importKey("raw", Buffer.from(cipherKey, "base64"), algorithm, false, [
            "decrypt",
        ]);
        buffer = Buffer.from(await crypto.subtle.decrypt(algorithm, key, buffer.subarray(32)));
    }
    const text = (encryptType === 3 ? buffer : inflate(buffer)).toString("utf8");
    return text ? JSON.parse(text) : null;
}

/** Tự nhận gzip hoặc zlib như pako.inflate; không có header nào khớp thì thử deflate thô */
function inflate(buffer: Buffer): Buffer {
    try {
        return zlib.unzipSync(buffer);
    } catch (error) {
        try {
            return zlib.inflateRawSync(buffer);
        } catch {
            throw error;
        }
    }
}

function toBuffer(data: WebSocket.RawData): Buffer | null {
    if (Buffer.isBuffer(data)) return data;
    if (data instanceof ArrayBuffer) return Buffer.from(data);
    if (Array.isArray(data)) return Buffer.concat(data);
    return null;
}

/**
 * Kênh lệnh đồng bộ (590 / 591 / 592 và sự kiện điều khiển "transfer_sync2") chạy CHUNG websocket của listener đang nghe.
 * Zalo chỉ giữ một kết nối Zalo Web mỗi tài khoản: mở kết nối thứ hai thì kết nối cũ bị đóng (mã 3000).
 *
 * Chỉ gắn thêm một bộ nghe vào websocket trong lúc đồng bộ rồi gỡ ra, không đụng tới bộ xử lý tin nhắn của listener.
 * Listener kết nối lại (websocket mới) thì tự gắn lại theo sự kiện "connected".
 */
export function createSyncChannel(source: Listener, logger: SyncHttp["logger"]): SyncChannel {
    const internals = source as unknown as ListenerInternals;
    const events = new EventEmitter();
    const pending = new Map<string, PendingRequest>();
    let ws: WebSocket | null = null;

    const rejectAll = (reason: string, code: string | null = null) => {
        for (const [id, request] of pending) {
            clearTimeout(request.timer);
            request.reject(new ZaloSyncError(`${reason} (cmd ${request.cmd})`, code));
            pending.delete(id);
        }
    };

    async function resolvePending(cmd: number, parsed: Json) {
        const candidates = [...pending.entries()].filter(([, request]) => request.cmd === cmd);
        if (!candidates.length) return;
        let decoded = parsed;
        if (typeof parsed.data === "string" && typeof parsed.encrypt === "number")
            decoded = (await decodeSyncData(parsed, internals.cipherKey)) || {};
        const inner = decoded.data && typeof decoded.data === "object" ? decoded.data : decoded;
        const reqId = [inner.reqId, decoded.reqId, parsed.reqId].find((id) => typeof id === "string");
        // Trả lời thường kèm reqId; không có thì lấy yêu cầu cũ nhất của lệnh này
        const entry = reqId ? candidates.find(([id]) => id === reqId) : candidates[0];
        if (!entry) return;
        const [id, request] = entry;
        clearTimeout(request.timer);
        pending.delete(id);
        request.resolve({
            code: Number(decoded.error_code ?? parsed.error_code ?? 0) || 0,
            message: String(decoded.error_message ?? parsed.error_message ?? ""),
            data: inner,
            raw: decoded,
        });
    }

    async function onFrame(raw: WebSocket.RawData) {
        const frame = toBuffer(raw);
        if (!frame || frame.length < 4) return;
        const version = frame[0];
        const cmd = frame.readUInt16LE(1);
        const subCmd = frame[3];
        if (version !== 1) return;
        const isControl = cmd === CMD_CONTROL && subCmd === 0;
        if (!isControl && !pending.size) return;
        try {
            const body = frame.subarray(4).toString("utf8");
            if (!body) return;
            const parsed = JSON.parse(body);
            if (!isControl) return await resolvePending(cmd, parsed);

            const decoded = await decodeSyncData(parsed, internals.cipherKey);
            for (const control of decoded?.data?.controls || []) {
                const content = control?.content;
                if (content?.act_type !== "transfer_sync2") continue;
                const data = typeof content.data === "string" ? JSON.parse(content.data) : content.data;
                events.emit("sync_event", { act: content.act, data: data ?? {} });
            }
        } catch (error) {
            logger.warn(`Cannot read websocket frame of cmd ${cmd}:`, error);
        }
    }

    const onClose = () => {
        rejectAll("Kết nối Zalo bị đóng trước khi có trả lời", SyncErrorCode.ConnectionClosed);
        // Phiên đang chờ điện thoại gửi dữ liệu (đã qua bước trả lời lệnh) cũng dừng ngay, không chờ hết giờ
        events.emit("connection_closed");
    };

    function detach() {
        if (!ws) return;
        ws.off("message", onFrame);
        ws.off("close", onClose);
        ws = null;
    }

    function attach(next: WebSocket | null) {
        if (!next || next === ws) return;
        detach();
        ws = next;
        ws.on("message", onFrame);
        ws.on("close", onClose);
    }

    const onConnected = () => attach(internals.ws);
    source.on("connected", onConnected);
    attach(internals.ws);

    return {
        sendRequest(cmd, subCmd, data, timeout = 10_000) {
            return new Promise((resolve, reject) => {
                if (internals.ws?.readyState !== WS_OPEN) {
                    reject(new ZaloSyncError("Listener Zalo chưa kết nối", SyncErrorCode.ConnectionClosed));
                    return;
                }
                attach(internals.ws);
                const reqId = `req_${internals.id++}`;
                const timer = setTimeout(() => {
                    pending.delete(reqId);
                    reject(new ZaloSyncError(`Request timed out (cmd ${cmd})`));
                }, timeout);
                timer.unref?.();
                pending.set(reqId, { cmd, resolve, reject, timer });
                source.sendWs({ version: 1, cmd, subCmd, data: { data, reqId } }, false);
            });
        },
        on: (event, handler) => void events.on(event, handler as (...args: unknown[]) => void),
        off: (event, handler) => void events.off(event, handler as (...args: unknown[]) => void),
        close() {
            source.off("connected", onConnected);
            detach();
            rejectAll("Đã đóng kênh đồng bộ");
            events.removeAllListeners();
        },
    };
}
