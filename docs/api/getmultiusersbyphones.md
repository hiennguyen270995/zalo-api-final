---
description: Tìm nhiều người dùng qua số điện thoại trong một lần gọi
---

# getMultiUsersByPhones

## api.getMultiUsersByPhones(phoneNumbers[, avatarSize])

### Parameters

* phoneNumbers `string` | `string[]`: tự bỏ ký tự không phải số, `0xxx` đổi thành `84xxx`
* avatarSize? `number` (mặc định `240`)

### Return

`Promise<GetMultiUsersByPhonesResponse>`

* Object có khóa là số điện thoại dạng `84xxxxxxxxx`, giá trị giống kết quả của [findUser](finduser.md)

### Examples

```javascript
const users = await api.getMultiUsersByPhones(["0901234567", "0912345678"]);
console.log(users["84901234567"]?.uid);
```
