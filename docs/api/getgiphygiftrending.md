---
description: Lấy GIF thịnh hành trên Giphy
---

# getGiphyGifTrending

## api.getGiphyGifTrending([offset[, limit]])

### Parameters

* offset? `number` (mặc định `0`)
* limit? `number` (mặc định `24`)

### Return

`Promise<GetGiphyGifTrendingResponse>`

* data_list `GiphyGif[]`: mỗi GIF có `id` và các bản `original`, `normal`, `hd`, `preview`
* has_more `number`

### Examples

```javascript
const { data_list, has_more } = await api.getGiphyGifTrending();
```
