---
description: Tìm sticker theo từ khóa (kèm bộ sticker và loại)
---

# searchSticker

## api.searchSticker(keyword[, limit])

### Parameters

* keyword `string`
* limit? `number` (mặc định `50`)

### Return

`Promise<SearchStickerResponse>`

* sticker_id `number`
* cate_id `number`
* type `number`

### Examples

```javascript
const stickers = await api.searchSticker("xin chào", 20);
const details = await api.getStickersDetail(stickers.map((sticker) => sticker.sticker_id));
```
