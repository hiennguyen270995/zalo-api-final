/**
 * Đồng bộ THẬT với điện thoại, đăng nhập bằng test/credentials.json. Chỉ đọc, chỉ in số lượng.
 *   npm run test:sync-phone               # 1 ngày gần nhất
 *   npm run test:sync-phone -- --days 3
 *
 * Mở websocket nên sẽ NGẮT phiên Zalo Web khác của tài khoản này, kể cả listener đang chạy ở nơi khác.
 * Mở sẵn Zalo trên điện thoại và bấm xác nhận khi được hỏi (chờ tối đa 2 phút).
 */
import assert from "node:assert/strict";
import { once } from "node:events";
import { SyncDeviceStatus } from "../dist/index.js";
import { login, reportFailure } from "./smoke.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

async function main() {
    const flag = process.argv.indexOf("--days");
    const days = flag > 0 ? Number(process.argv[flag + 1]) : 1;
    if (!(days > 0 && days <= 30)) throw new Error("--days phải từ 1 đến 30");
    const { api } = await login();
    api.listener.on("error", () => {});
    const ready = once(api.listener, "cipher_key", { signal: AbortSignal.timeout(20_000) });
    api.listener.start();
    await ready;
    console.log("Đã gửi yêu cầu: hãy mở Zalo trên điện thoại và bấm xác nhận");

    try {
        const from = Date.now() - days * DAY_MS;
        const { conversations, errors } = await api.syncMessagesFromPhone({
            from,
            deviceName: "Test SDK",
            onProgress: ({ type, status, total, conversations: done, messages }) => {
                if (type === "device_status") console.log(`  điện thoại: ${SyncDeviceStatus[status] ?? status}`);
                if (type === "conversations") console.log(`  ${total} hội thoại`);
                if (type === "messages") console.log(`  xong ${done} hội thoại, ${messages} tin`);
            },
        });
        const messages = conversations.flatMap((conversation) => conversation.messages);
        const count = (list, match) => list.filter(match).length;
        assert.ok(conversations.length > 0, "không có hội thoại nào");
        assert.ok(messages.length > 0, "không có tin nào, thử tăng --days");
        assert.ok(
            conversations.some(({ threadId }) => threadId),
            "không giải được id hội thoại nào",
        );
        assert.ok(
            messages.some(({ msgType, content }) => msgType === 0 && content),
            "không đọc được tin chữ nào",
        );
        console.log(`\nĐẠT  ${conversations.length} hội thoại, ${messages.length} tin`);
        console.log(`  không giải được id: ${count(conversations, (c) => !c.threadId)} hội thoại`);
        console.log(`  không rõ người gửi: ${count(messages, (m) => !m.uidFrom)} tin`);
        console.log(`  tin cũ hơn khoảng yêu cầu: ${count(messages, (m) => m.ts < from)}, phần lỗi: ${errors.length}`);
    } finally {
        api.listener.stop();
    }
}

main().catch(reportFailure);
