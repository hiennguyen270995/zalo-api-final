'use strict';

exports.SyncErrorCode = void 0;
(function (SyncErrorCode) {
    /** Kết nối Zalo chưa mở hoặc bị đóng giữa chừng: kết nối lại rồi gửi tiếp là an toàn */
    SyncErrorCode["ConnectionClosed"] = "WS_CLOSED";
    /** Người gọi dừng đồng bộ (options.signal / options.shouldStop) */
    SyncErrorCode["Cancelled"] = "SYNC_CANCELLED";
})(exports.SyncErrorCode || (exports.SyncErrorCode = {}));
/**
 * Lỗi khi đồng bộ tin nhắn từ điện thoại.
 *
 * `code` là SyncErrorCode, SyncDeviceStatus (điện thoại từ chối, bận...), mã lỗi số của Zalo, hoặc null.
 */
class ZaloSyncError extends Error {
    constructor(message, code = null) {
        super(message);
        this.name = "ZaloSyncError";
        this.code = code;
    }
}

exports.ZaloSyncError = ZaloSyncError;
