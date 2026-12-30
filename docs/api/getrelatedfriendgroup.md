---
description: Lấy các nhóm chung với bạn bè
---

# getRelatedFriendGroup

## api.getRelatedFriendGroup(friendId)

### Parameters

* friendId `string` | `string[]`

### Return

`Promise<GetRelatedFriendGroupResponse>`

* groupRelateds `Record<string, string[]>`: id bạn bè -> danh sách id nhóm chung

### Examples

```javascript
const { groupRelateds } = await api.getRelatedFriendGroup(friendId);
console.log(groupRelateds[friendId]);
```
