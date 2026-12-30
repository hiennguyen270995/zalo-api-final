---
description: Đổi id mã hóa của giao thức đồng bộ sang id thật
---

# decryptGlobalID

## api.decryptGlobalID(ids)

`syncMessagesFromPhone` đã tự gọi hàm này, bạn chỉ cần dùng khi tự xử lý giao thức đồng bộ.

### Parameters

* ids `string` | `string[]`

### Return

`Promise<Record<string, string>>`: id mã hóa -> id người dùng / id nhóm. Id mà Zalo không giải được sẽ không có trong kết quả.

### Examples

```javascript
const ids = await api.decryptGlobalID(["id-1", "id-2"]);
console.log(ids["id-1"]);
```
