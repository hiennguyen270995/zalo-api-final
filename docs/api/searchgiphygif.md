---
description: Tìm GIF trên Giphy
---

# searchGiphyGif

## api.searchGiphyGif(keyword[, offset[, limit]])

### Parameters

* keyword `string`
* offset? `number` (mặc định `0`)
* limit? `number` (mặc định `24`)

### Return

`Promise<SearchGiphyGifResponse>`

* data_list `GiphyGif[]`: mỗi GIF có `id` và các bản `original`, `normal`, `hd`, `preview`
* has_more `number`

### Examples

```javascript
const { data_list, has_more } = await api.searchGiphyGif("mèo");
```
