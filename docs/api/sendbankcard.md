---
description: Gửi thẻ ngân hàng
---

# sendBankCard

## api.sendBankCard(payload, threadId, type)

### Parameters

* payload
  * binBank `BinBankCard`
    * Mã ngân hàng của Zalo (xem tại https://developers.zalo.me/docs/zalo-notification-service/phu-luc/danh-sach-bin-code)
  * numAccBank `string`
    * Số tài khoản ngân hàng
  * nameAccBank `string?`
    * Tên chủ tài khoản ngân hàng (tự động chuyển thành chữ hoa)
* threadId `string`
  * id của người dùng hoặc nhóm
* type `ThreadType?`
  * loại thread: người dùng/nhóm, mặc định là người dùng

### Return

`Promise<SendBankCardResponse>`

#### SendBankCardResponse

* Hàm này hiện tại trả về một chuỗi rỗng `""` (`string`) khi gửi thẻ ngân hàng thành công.

### Examples

Gửi tài khoản ngân hàng tới 1 nhóm

```javascript
import { ThreadType } from "zalo-api-final";

const threadId = "0000000000000000000";

api.sendBankCard(
    {
        binBank: "422589",          // Mã BIN ngân hàng (Ví dụ: VPBank)
        numAccBank: "123456789",    // Số tài khoản
        nameAccBank: "NGUYEN VAN A" // Tên chủ tài khoản (Không bắt buộc)
    },
    threadId,
    ThreadType.Group
)
    .then(() => console.log("Gửi thẻ ngân hàng thành công!"))
    .catch(console.error);