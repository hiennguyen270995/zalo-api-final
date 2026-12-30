/**
 * Module wasm tối thiểu cùng giao diện với libzproto, không mã hóa gì:
 * - tạo khóa: trả về dữ liệu có sẵn;
 * - giải mã: trả lại nguyên dữ liệu đưa vào, sessionRecord luôn là "record";
 * - decryptMessage báo lỗi có nội dung là sessionRecord nếu sessionRecord không phải 6 byte.
 * Dữ liệu chỉ đúng khi SDK gọi đúng malloc và các import; gọi nhầm realloc / free thì module dừng đột ngột.
 */
export const LAYOUT_BEFORE_12_2026 = ["exception", "free", "malloc", "realloc"];
export const LAYOUT_12_2026 = ["exception", "malloc", "realloc", "free"];

const ERROR_NEW = "__wbindgen_error_new";
const IMPORTS = [ERROR_NEW, "__wbindgen_memory", "__wbg_buffer_609cc3eee51ed158"];
const NEW_BYTES = "__wbg_newwithbyteoffsetandlength_d97e637ebe145a9a";

export function buildWasm({ importName = ERROR_NEW, layout = LAYOUT_12_2026 } = {}) {
    const uleb = (n) => (n < 128 ? [n] : [(n & 127) | 128, ...uleb(n >>> 7)]);
    const sleb = (n) => (n < 64 ? [n] : [(n & 127) | 128, ...sleb(n >> 7)]);
    const vec = (items) => [...uleb(items.length), ...items.flat()];
    const str = (text) => vec([...Buffer.from(text)].map((byte) => [byte]));
    const section = (id, body) => [id, ...uleb(body.length), ...body];
    const code = (ops) => [...uleb(ops.length + 2), 0, ...ops, 0x0b];
    const type = (params, results) => [0x60, ...vec(Array(params).fill([0x7f])), ...vec(Array(results).fill([0x7f]))];
    const i32 = (n) => [0x41, ...sleb(n)];
    const arg = (n) => [0x20, n];
    const load = (offset) => [0x28, 2, offset];
    const store = (offset) => [0x36, 2, offset];
    const call = (n) => [0x10, n];
    const types = [type(0, 0), type(0, 1), type(1, 0), type(1, 1), type(2, 0), type(2, 1), type(3, 0), type(3, 1)];
    types.push(type(4, 1), type(5, 0), type(13, 0));
    const T = { v: 0, r: 1, i: 2, ir: 3, ii: 4, iir: 5, iii: 6, iiir: 7, iiiir: 8, i5: 9, i13: 10 };

    const importNames = [importName, ...IMPORTS.slice(1), NEW_BYTES];
    const importTypes = [T.iir, T.r, T.ir, T.iiir];
    // new Uint8Array(memory.buffer, ptr, len)
    const bytes = (ptr, len) => [...call(1), ...call(2), ...ptr, ...len, ...call(3)];
    const KEY = 64; // 32 byte khóa có sẵn
    const RECORD = 100; // "record"
    // Vùng kết quả của lần giải mã gần nhất: [ptr, len]
    const RESULT = 48;
    const keepInput = [...i32(RESULT), ...arg(1), ...store(0), ...i32(RESULT), ...arg(2), ...store(4)];
    const ok = [...arg(0), ...i32(RESULT), ...store(0), ...arg(0), ...i32(0), ...store(8)];
    const plaintext = bytes([...i32(RESULT), ...load(0)], [...i32(RESULT), ...load(4)]);
    const failWithRecord = [
        ...arg(0),
        ...arg(3),
        ...arg(4),
        ...call(0),
        ...store(4),
        ...arg(0),
        ...i32(1),
        ...store(8),
    ];
    const TRAP = [0x00];

    const functions = {
        stack: [T.ir, i32(16)],
        exception: [T.i, []],
        malloc: [T.iir, [0x23, 0, 0x23, 0, ...arg(0), 0x6a, 0x24, 0]], // bộ cấp phát tăng dần
        realloc: [T.iiiir, TRAP],
        free: [T.iii, TRAP],
        freeObject: [T.ii, []],
        generate: [T.i, ok],
        key: [T.ir, bytes(i32(KEY), i32(32))],
        record: [T.ir, bytes(i32(RECORD), i32(6))],
        plaintext: [T.ir, plaintext],
        decryptMetadata: [T.i13, [...keepInput, ...ok]],
        // if (recordLen == 6) thành công else lỗi
        decryptMessage: [
            T.i5,
            [...arg(4), ...i32(6), 0x46, 0x04, 0x40, ...keepInput, ...ok, 0x05, ...failWithRecord, 0x0b],
        ],
    };
    const names = Object.keys(functions);
    const func = (name, target) => [...str(name), 0, importNames.length + names.indexOf(target)];
    const PAGES = 16;
    return Uint8Array.from([
        ...[0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0],
        ...section(1, vec(types)),
        ...section(2, vec(importNames.map((name, i) => [...str("wbg"), ...str(name), 0, importTypes[i]]))),
        ...section(3, vec(names.map((name) => [functions[name][0]]))),
        ...section(5, vec([[0, PAGES]])),
        ...section(6, vec([[0x7f, 1, ...i32(1024), 0x0b]])),
        ...section(
            7,
            vec([
                [...str("memory"), 2, 0],
                func("__wbindgen_add_to_stack_pointer", "stack"),
                func("zprotoEd25519GenerateKeyPair", "generate"),
                func("zprotoed25519keypair_publicKey", "key"),
                func("zprotoed25519keypair_privateKey", "key"),
                func("__wbg_zprotoed25519keypair_free", "freeObject"),
                func("zprotoSync2DecryptMetadata", "decryptMetadata"),
                func("zprotosyncmetadatadecrypted_sessionId", "key"),
                func("zprotosyncmetadatadecrypted_plaintext", "plaintext"),
                func("zprotosyncmetadatadecrypted_senderIdentity", "key"),
                func("zprotosyncmetadatadecrypted_sessionRecord", "record"),
                func("__wbg_zprotosyncmetadatadecrypted_free", "freeObject"),
                func("zprotoSync2DecryptMessage", "decryptMessage"),
                func("zprotosyncmessagedecrypted_sessionId", "key"),
                func("zprotosyncmessagedecrypted_plaintext", "plaintext"),
                func("__wbg_zprotosyncmessagedecrypted_free", "freeObject"),
                ...layout.map((role, index) => func(`__wbindgen_export_${index}`, role)),
            ]),
        ),
        ...section(10, vec(names.map((name) => code(functions[name][1])))),
        ...section(11, vec([[0, ...i32(RECORD), 0x0b, ...str("record")]])),
    ]);
}

/** Ba trang mà SDK tải để tìm module */
export function wasmPages(bytes = buildWasm()) {
    return {
        "https://chat.zalo.me/": '<script src="sync-v2-worker.abc123.js"></script>',
        "https://chat.zalo.me/sync-v2-worker.abc123.js": '"libs/libzproto_wasm_bg.def456.wasm"',
        "https://chat.zalo.me/libs/libzproto_wasm_bg.def456.wasm": bytes,
    };
}
