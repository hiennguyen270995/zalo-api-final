---
description: Lấy từ khóa gợi ý để tìm sticker
---

# getStickerSuggestedKeywords

## api.getStickerSuggestedKeywords()

### Parameters

Không có

### Return

`Promise<GetStickerSuggestedKeywordsResponse>`

* keywords `string[]`
* expired_time `number`
* word_search `number`

### Examples

```javascript
const { keywords } = await api.getStickerSuggestedKeywords();
```
