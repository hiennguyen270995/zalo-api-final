---
description: Bỏ phiếu hoặc rút phiếu trong cuộc bình chọn
---

# votePoll

## api.votePoll(pollId, optionIds)

### Parameters

* pollId `number` | `string`
* optionIds `number` | `number[]`: mảng rỗng để rút phiếu

### Return

`Promise<VotePollResponse>`

* options `PollOptions[]`

### Examples

```javascript
await api.votePoll(pollId, [optionId]);
await api.votePoll(pollId, []); // rút phiếu
```
