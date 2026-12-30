/**
 * Kiểm tra SDK còn đọc được dữ liệu đồng bộ với bản web Zalo HIỆN TẠI. Chạy khi Zalo đổi bản web hoặc đồng bộ báo lỗi libzproto.
 *   npm run test:sync-crypto
 *
 * Tải module mã hóa công khai của chat.zalo.me, dùng nó đóng vai điện thoại (chạy tại máy) rồi cho SDK đồng bộ.
 * Không đăng nhập, không cần điện thoại, không gửi gì tới tài khoản nào.
 */
import assert from "node:assert/strict";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { loadPhoneCrypto } from "./phoneCrypto.mjs";
import { startPhone } from "./unit/fakePhone.mjs";
import { builds, createApi, gidResponse } from "./unit/helper.mjs";

const ZALO_WEB = "https://chat.zalo.me/";
const USER_AGENT =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

/** Tải ba trang mà SDK sẽ hỏi: trang web, script đồng bộ, module wasm */
export async function downloadPages() {
    const get = async (url) => {
        const response = await fetch(url, { headers: { "user-agent": USER_AGENT } });
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        return Buffer.from(await response.arrayBuffer());
    };
    const find = (content, pattern, what) => {
        const found = content.toString().match(pattern)?.[0];
        if (!found) throw new Error(`không tìm thấy ${what} trên web Zalo`);
        return ZALO_WEB + found;
    };
    const html = await get(ZALO_WEB);
    const workerUrl = find(html, /sync-v2-worker\.[0-9a-f]+\.js/, "script đồng bộ");
    const worker = await get(workerUrl);
    const wasmUrl = find(worker, /libs\/libzproto_wasm_bg\.[0-9a-f]+\.wasm/, "module libzproto");
    const wasm = await get(wasmUrl);
    return { pages: { [ZALO_WEB]: html, [workerUrl]: worker, [wasmUrl]: wasm }, wasm, wasmUrl };
}

/** Điện thoại mã hóa thật: một khóa định danh cho cả lần, khóa phiên riêng cho mỗi yêu cầu */
export function realCrypto(wasm) {
    const phone = loadPhoneCrypto(wasm);
    const identityKey = phone.generateKeyPair();
    return ({ ik, ek }) => {
        let record;
        return {
            metadata(data) {
                const receiver = [ik, ek].map((key) => Buffer.from(key, "base64"));
                const { ciphertext, sessionRecord } = phone.encryptMetadata(data, identityKey, ...receiver);
                record = sessionRecord;
                return ciphertext;
            },
            message: (data) => phone.encryptMessage(data, record),
        };
    };
}

async function main() {
    const { pages, wasm, wasmUrl } = await downloadPages();
    console.log(`Module: ${wasmUrl.split("/").pop()} (${wasm.length} byte)`);
    const long = "tin nhắn dài ".repeat(5000);
    for (const [name, sdk] of Object.entries(builds)) {
        const conversations = Array.from({ length: 40 }, (_, i) => ({ convId: `n${i}`, convType: 2, lastTs: 100 + i }));
        const messages = Object.fromEntries(
            conversations.map(({ convId }, i) => [
                `group/${convId}`,
                [{ senderId: "s1", globalId: String(i + 1), timestamp: 1, content: i === 39 ? long : `nội dung ${i}` }],
            ]),
        );
        const phone = await startPhone({ conversations, messages, pages, crypto: realCrypto(wasm) });
        const resolve = (ids) => Object.fromEntries(ids.map((id) => [id, id]));
        const fetch = (url) => (url.includes("/api/gid/decrypt") ? gidResponse(url, resolve) : phone.fetch(url));
        const { api } = createApi(sdk, { fetch, wsUrl: phone.url });
        try {
            const ready = once(api.listener, "cipher_key");
            api.listener.start();
            await ready;
            const result = await api.syncMessagesFromPhone({ from: 0, requestGapMs: 0, batchTimeout: 5000 });
            assert.deepEqual(result.errors, []);
            assert.equal(result.conversations.length, 40);
            for (const { threadId, messages: received } of result.conversations) {
                assert.equal(received.length, 1);
                assert.equal(received[0].content, messages[`group/${threadId}`][0].content);
            }
            console.log(`ĐẠT  [${name}] giải mã đúng 40 hội thoại, 40 tin`);
        } finally {
            api.listener.stop();
            await phone.close();
        }
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch((error) => {
        console.error(`LỖI  ${error.message}`);
        process.exitCode = 1;
    });
}
