---
description: Đồng bộ hội thoại và tin nhắn cũ từ điện thoại
---

# syncMessagesFromPhone

## api.syncMessagesFromPhone([options])

Lấy hội thoại và tin nhắn đang lưu trên **điện thoại**, như nút "Đồng bộ tin nhắn" của Zalo Web.

Điều kiện:

* `api.listener` đã chạy và đã nhận khóa (sự kiện `cipher_key`). Hàm dùng chung kết nối này, không mở kết nối thứ hai.
* Điện thoại đang online và người dùng bấm xác nhận trên Zalo.

### Parameters

* options? `SyncMessagesFromPhoneOptions`
*   * from? `number`: chỉ lấy tin từ thời điểm này (mili giây), mặc định 14 ngày trước
*   * deviceName? `string`: tên hiện trên hộp xác nhận của điện thoại
*   * confirmTimeout? `number`: thời gian chờ xác nhận, mặc định 120000 ms
*   * batchTimeout? `number`: thời gian chờ giữa hai đợt dữ liệu, mặc định 30000 ms
*   * messages? `boolean`: `false` để chỉ lấy danh sách hội thoại
*   * requestGapMs? `number`: nghỉ giữa hai yêu cầu, mặc định 2500 ms. Gửi quá nhanh thì Zalo ngắt kết nối
*   * onBatch? `(conversations) => void | Promise`: nhận từng đợt (tối đa 30 hội thoại) để lưu ngay. Khi có `onBatch`, `messages` trong kết quả cuối là mảng rỗng
*   * onProgress? `(progress) => void`
*   * reconnect? `() => Promise`: được gọi khi mất kết nối giữa chừng, hãy chờ listener kết nối lại rồi trả về. SDK gửi tiếp phần còn dở, điện thoại không hỏi lại. Không truyền thì mất kết nối là lỗi
*   * maxResumes? `number`: số lần nối lại tối đa, mặc định 3
*   * shouldStop? `() => boolean`, waitIfPaused? `() => Promise`: dừng hoặc tạm dừng trước yêu cầu kế tiếp
*   * signal? `AbortSignal`: dừng ngay

### Return

`Promise<SyncMessagesFromPhoneResponse>`

* conversations `SyncedConversation[]`: mới nhất trước. `threadId` là `null` nếu Zalo không giải được id
* errors `SyncPartitionError[]`: các hội thoại mà điện thoại không gửi được
* resumes `number`: số lần đã nối lại

### Errors

`ZaloSyncError` với `code`:

* `SyncErrorCode.ConnectionClosed`: listener chưa kết nối hoặc bị ngắt
* `SyncErrorCode.Cancelled`: đã dừng qua `signal`, `shouldStop` hoặc `waitIfPaused`
* `SyncDeviceStatus.UserReject`, `UserCancel`, `Busy`, `LowStorage`, `Logout`: điện thoại không thực hiện
* số khác: mã Zalo trả về, phản hồi đầy đủ ở `error.ack`
* `null`: hết giờ chờ hoặc dữ liệu không đọc được

### Examples

```javascript
import { once } from "node:events";

const ready = once(api.listener, "cipher_key");
api.listener.start();
await ready;

const { conversations, errors } = await api.syncMessagesFromPhone({
    from: Date.now() - 3 * 24 * 60 * 60 * 1000,
    deviceName: "Ứng dụng của tôi",
    onBatch: async (batch) => {
        for (const conversation of batch) await save(conversation.threadId, conversation.messages);
    },
    onProgress: (progress) => console.log(progress.type),
});
console.log(conversations.length, errors.length);
```
