import type { Listener } from "../apis/listen.js";
import type { SyncHttp } from "./types.js";
export type SyncReply = {
    code: number;
    message: string;
    data: Record<string, unknown>;
    /** Cả phản hồi đã giải mã, để ghi log khi Zalo từ chối */
    raw: unknown;
};
export type SyncEvent = {
    act: string;
    data: Record<string, unknown>;
};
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
type Json = any;
/**
 * Như decodeEventData trong utils nhưng đọc bằng JSON thường: id của giao thức đồng bộ đều là chuỗi, không cần JSONBig.
 */
export declare function decodeSyncData(parsed: Json, cipherKey?: string): Promise<Json>;
/**
 * Kênh lệnh đồng bộ (590 / 591 / 592 và sự kiện điều khiển "transfer_sync2") chạy CHUNG websocket của listener đang nghe.
 * Zalo chỉ giữ một kết nối Zalo Web mỗi tài khoản: mở kết nối thứ hai thì kết nối cũ bị đóng (mã 3000).
 *
 * Chỉ gắn thêm một bộ nghe vào websocket trong lúc đồng bộ rồi gỡ ra, không đụng tới bộ xử lý tin nhắn của listener.
 * Listener kết nối lại (websocket mới) thì tự gắn lại theo sự kiện "connected".
 */
export declare function createSyncChannel(source: Listener, logger: SyncHttp["logger"]): SyncChannel;
export {};
