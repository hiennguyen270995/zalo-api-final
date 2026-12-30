/**
 * Phía ĐIỆN THOẠI của libzproto: mã hóa dữ liệu đồng bộ bằng chính module thật của Zalo.
 * Viết độc lập với src/sync/zproto.ts để kiểm chứng phần giải mã của SDK, không dùng trong sản phẩm.
 */
import crypto from "node:crypto";

export function loadPhoneCrypto(bytes) {
    const objects = [undefined];
    const put = (value) => objects.push(value) - 1;
    const get = (index) => objects[index];
    let wasm;
    const memory = () => Buffer.from(wasm.memory.buffer);
    const text = (ptr, len) => memory().toString("utf8", ptr >>> 0, (ptr >>> 0) + len);

    const implementations = {
        __wbindgen_object_drop_ref: () => {},
        __wbindgen_object_clone_ref: (a) => put(get(a)),
        __wbindgen_string_new: (ptr, len) => put(text(ptr, len)),
        __wbindgen_error_new: (ptr, len) => put(new Error(text(ptr, len))),
        __wbindgen_memory: () => put(wasm.memory),
        __wbg_buffer: (a) => put(get(a).buffer),
        __wbg_newwithbyteoffsetandlength: (a, ptr, len) => put(new Uint8Array(get(a), ptr >>> 0, len >>> 0)),
        __wbg_newwithlength: (len) => put(new Uint8Array(len >>> 0)),
        __wbg_new: (a) => put(new Uint8Array(get(a))),
        __wbg_set: (a, b, offset) => get(a).set(get(b), offset >>> 0),
        __wbg_subarray: (a, from, to) => put(get(a).subarray(from >>> 0, to >>> 0)),
        __wbg_static_accessor_GLOBAL_THIS: () => put(globalThis),
        __wbg_static_accessor_GLOBAL: () => put(globalThis),
        __wbg_static_accessor_SELF: () => 0,
        __wbg_static_accessor_WINDOW: () => 0,
        // getrandom hỏi globalThis.crypto; trả bản của node:crypto để chạy được trên mọi bản Node.js
        __wbg_crypto: () => put(crypto.webcrypto),
        __wbg_getRandomValues: (a, b) => void get(a).getRandomValues(get(b)),
        __wbindgen_is_object: (a) => typeof get(a) === "object" && get(a) !== null,
        __wbindgen_is_undefined: (a) => get(a) === undefined,
        __wbindgen_is_string: (a) => typeof get(a) === "string",
        __wbindgen_is_function: (a) => typeof get(a) === "function",
        __wbg_process: () => put(undefined),
        __wbindgen_throw: (ptr, len) => {
            throw new Error(text(ptr, len));
        },
    };
    const module = new WebAssembly.Module(bytes);
    const imports = {};
    for (const { module: from, name } of WebAssembly.Module.imports(module)) {
        const implementation = implementations[name.replace(/_[0-9a-f]{16}$/, "")];
        (imports[from] ??= {})[name] =
            implementation ??
            (() => {
                throw new Error(`phoneCrypto chưa hỗ trợ import ${name}`);
            });
    }
    wasm = new WebAssembly.Instance(module, imports).exports;
    const malloc = Object.entries(wasm).find(([name, fn]) => /^__wbindgen_export_/.test(name) && fn.length === 2)[1];

    /** Gọi hàm nhận các mảng byte, trả về con trỏ tới kết quả */
    function call(name, args, extra = []) {
        const ret = wasm.__wbindgen_add_to_stack_pointer(-16);
        try {
            const params = args.flatMap((data) => {
                const ptr = malloc(data.length, 1) >>> 0;
                new Uint8Array(wasm.memory.buffer).set(data, ptr);
                return [ptr, data.length];
            });
            wasm[name](ret, ...params, ...extra);
            const view = new DataView(wasm.memory.buffer);
            if (view.getInt32(ret + 8, true)) throw new Error(`${name}: ${get(view.getInt32(ret + 4, true))}`);
            return view.getInt32(ret, true) >>> 0;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    const read = (getter, ptr) => Uint8Array.from(get(wasm[getter](ptr)));

    return {
        generateKeyPair() {
            const ptr = call("zprotoEd25519GenerateKeyPair", []);
            return {
                publicKey: read("zprotoed25519keypair_publicKey", ptr),
                privateKey: read("zprotoed25519keypair_privateKey", ptr),
            };
        },
        /** Mã hóa đợt đầu cho khóa của người nhận; sessionRecord dùng để mã hóa các đợt sau */
        encryptMetadata(plaintext, identityKey, receiverIdentity, receiverEphemeral) {
            const { publicKey, privateKey } = identityKey;
            const args = [plaintext, publicKey, privateKey, receiverIdentity, receiverEphemeral];
            const ptr = call("zprotoSync2CreateMetadataCipher", args, [0, 0]);
            return {
                ciphertext: read("zprotosyncmetadataencrypted_ciphertext", ptr),
                sessionRecord: read("zprotosyncmetadataencrypted_sessionRecord", ptr),
            };
        },
        encryptMessage(plaintext, sessionRecord) {
            const ptr = call("zprotoSync2EncryptMessage", [plaintext, sessionRecord]);
            return read("zprotosyncmessageencrypted_ciphertext", ptr);
        },
    };
}
