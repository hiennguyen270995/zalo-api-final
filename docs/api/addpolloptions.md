---
description: Thêm lựa chọn vào cuộc bình chọn
---

# addPollOptions

## api.addPollOptions(payload)

### Parameters

* payload `AddPollOptionsPayload`
*   * pollId `number` | `string`
*   * options `{ content: string, voted: boolean }[]`
*   * votedOptionIds? `number[]`: id các lựa chọn cũ mà bạn đang chọn

### Return

`Promise<AddPollOptionsResponse>`

* options `PollOptions[]`

### Examples

```javascript
await api.addPollOptions({
    pollId,
    options: [{ content: "Lựa chọn mới", voted: false }],
    votedOptionIds: [],
});
```
