import { ZaloSyncError } from "../Errors/ZaloSyncError.js";
import type { SyncChannel } from "./channel.js";
import type { SyncHttp } from "./types.js";
import type { KeyPair, ZProto } from "./zproto.js";
/** Trạng thái của điện thoại khi nhận yêu cầu đồng bộ */
export declare enum SyncDeviceStatus {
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
    Logout = 10
}
export declare enum SyncTaskPriority {
    High = 0,
    Low = 2
}
export type SyncQuery = {
    partition: string;
    from: number;
    to: number;
    limit: number;
};
export type SyncRequest = {
    type: "conversation" | "message";
    priority: SyncTaskPriority;
    queries: SyncQuery[];
};
export type SyncPartitionError = {
    partition: string;
    code: number;
};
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
export declare const cancelledError: () => ZaloSyncError;
/**
 * Một yêu cầu tới điện thoại: gửi, gom mọi đợt dữ liệu điện thoại tải lên, rồi giải mã.
 *
 * @param identityKey cặp khóa dùng chung cho mọi yêu cầu của một lần đồng bộ
 *
 * @throws {ZaloSyncError} Zalo từ chối, điện thoại từ chối, hết giờ hoặc không giải mã được
 */
export declare function runSyncSession(http: SyncHttp, channel: SyncChannel, zproto: ZProto, identityKey: KeyPair, settings: SyncSessionSettings): Promise<{
    chunks: Uint8Array[];
    errors: SyncPartitionError[];
}>;
