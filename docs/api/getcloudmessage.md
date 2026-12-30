---
description: Lấy lịch sử tin nhắn của một nhóm, từng trang 50 tin
---

# getCloudMessage

## api.getCloudMessage(groupId[, lastMsgId[, options]])

### Parameters

* groupId `string`
* lastMsgId? `string`: `lastMsgId` của trang trước, bỏ trống để lấy tin mới nhất
* options? `GetCloudMessageOptions`
*   * isOld? `boolean` | `number`: `isOld` của trang trước
*   * localMsgIds? `string[]`: id các tin đã có

### Return

`Promise<GetCloudMessageResponse>`

* groupMsgs `TGroupMessage[]`: tin thô, có thể thiếu `idTo`
* lastMsgId `string`: con trỏ của trang sau
* hasMore `number`: `1` nếu còn tin cũ hơn
* isOld `number`: truyền lại vào `options.isOld`
* isFiltered `number`: `1` nếu Zalo đã lọc bớt tin
* 
* Lỗi có `code` là `-69`: đã hết tin để tải.

### Examples

```javascript
let page = await api.getCloudMessage(groupId);
while (page.hasMore) {
    const next = await api.getCloudMessage(groupId, page.lastMsgId, { isOld: page.isOld });
    if (next.groupMsgs.length === 0 || next.lastMsgId === page.lastMsgId) break;
    page = next;
}
```
