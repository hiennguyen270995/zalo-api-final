export declare enum SyncErrorCode {
    /** Kết nối Zalo chưa mở hoặc bị đóng giữa chừng: kết nối lại rồi gửi tiếp là an toàn */
    ConnectionClosed = "WS_CLOSED",
    /** Người gọi dừng đồng bộ (options.signal / options.shouldStop) */
    Cancelled = "SYNC_CANCELLED"
}
/**
 * Lỗi khi đồng bộ tin nhắn từ điện thoại.
 *
 * `code` là SyncErrorCode, SyncDeviceStatus (điện thoại từ chối, bận...), mã lỗi số của Zalo, hoặc null.
 */
export declare class ZaloSyncError extends Error {
    code: string | number | null;
    /** Phản hồi của Zalo khi yêu cầu bị từ chối */
    ack?: unknown;
    constructor(message: string, code?: string | number | null);
}
