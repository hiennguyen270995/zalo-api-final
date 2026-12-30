import assert from "node:assert/strict";
import test from "node:test";
import { LAYOUT_12_2026, LAYOUT_BEFORE_12_2026, buildWasm, wasmPages } from "./fakeWasm.mjs";

const logger = { verbose() {} };
let copy = 0;
/** loadZProto nhớ module theo tiến trình: mỗi test nạp một bản riêng */
async function load(pages) {
    const requested = [];
    const { loadZProto } = await import(`../../dist/sync/zproto.js?copy=${copy++}`);
    const http = {
        logger,
        request: async (url) => {
            requested.push(url);
            return url in pages ? new Response(pages[url]) : new Response("", { status: 404 });
        },
    };
    return { zproto: await loadZProto(http), again: () => loadZProto(http), requested };
}
const text = (data) => Buffer.from(data).toString();

for (const [name, layout] of [
    ["12/2026", LAYOUT_12_2026],
    ["trước 12/2026", LAYOUT_BEFORE_12_2026],
]) {
    test(`zproto, bản Zalo ${name}: tạo khóa, đưa dữ liệu vào và lấy ra đúng, giữ nội dung lỗi`, async () => {
        const { zproto } = await load(wasmPages(buildWasm({ layout })));
        const key = zproto.generateKeyPair();
        assert.equal(key.publicKey.length, 32);
        const metadata = zproto.decryptMetadata(Buffer.from("khóa"), key, key.privateKey);
        assert.equal(text(metadata.plaintext), "khóa");
        assert.equal(text(metadata.sessionRecord), "record");
        assert.equal(text(zproto.decryptMessage(Buffer.from("tin"), metadata.sessionRecord).plaintext), "tin");
        assert.throws(() => zproto.decryptMessage(Buffer.from("tin"), Buffer.from("sai khoa")), {
            name: "ZaloSyncError",
            message: "libzproto error: sai khoa",
        });
    });
}

test("zproto: chỉ tải module một lần mỗi tiến trình", async () => {
    const { again, requested } = await load(wasmPages());
    await again();
    assert.deepEqual(requested, Object.keys(wasmPages()));
});

test("zproto: import lạ hoặc thiếu hàm cấp phát thì báo không tương thích", async () => {
    await assert.rejects(
        load(wasmPages(buildWasm({ importName: "__wbindgen_la" }))),
        /not compatible with this version of zalo-api-sdk: unknown import wbg\.__wbindgen_la/,
    );
    const layout = ["exception", "realloc", "free"];
    await assert.rejects(load(wasmPages(buildWasm({ layout }))), /missing runtime export \(malloc\)/);
});

test("zproto: không tìm thấy module trên chat.zalo.me thì nêu rõ bước hỏng", async () => {
    const pages = wasmPages();
    await assert.rejects(load({}), /Failed to load https:\/\/chat\.zalo\.me\/: 404/);
    await assert.rejects(load({ ...pages, "https://chat.zalo.me/": "" }), /cannot find the sync worker script/);
    const worker = "https://chat.zalo.me/sync-v2-worker.abc123.js";
    await assert.rejects(load({ ...pages, [worker]: "" }), /cannot find the libzproto module/);
});
