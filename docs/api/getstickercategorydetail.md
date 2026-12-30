---
description: Lấy các sticker trong một bộ
---

# getStickerCategoryDetail

## api.getStickerCategoryDetail(cateId)

### Parameters

* cateId `number`

### Return

`Promise<GetStickerCategoryDetailResponse>`

* Mảng `StickerDetail`, xem [getStickersDetail](getstickersdetail.md)

### Examples

```javascript
const stickers = await api.getStickerCategoryDetail(cateId);
```
