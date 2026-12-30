---
description: Lấy thông tin một bộ sticker
---

# getStickerCategoryInfo

## api.getStickerCategoryInfo(cateId)

### Parameters

* cateId `number`

### Return

`Promise<GetStickerCategoryInfoResponse>`

* id `number`
* name `string`
* iconUrl `string`
* thumbUrl `string`
* totalImage `number`

### Examples

```javascript
const info = await api.getStickerCategoryInfo(cateId);
```
