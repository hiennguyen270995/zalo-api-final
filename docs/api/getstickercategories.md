---
description: Lấy danh sách bộ sticker của tài khoản
---

# getStickerCategories

## api.getStickerCategories()

### Parameters

Không có

### Return

`Promise<GetStickerCategoriesResponse>`

* data `unknown[]`: id bộ sticker, hoặc object chứa id
* exCateIds `number[]`
* dataUrl `string`
* cs `string`

### Examples

```javascript
const categories = await api.getStickerCategories();
```
