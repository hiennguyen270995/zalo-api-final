// Chuyển từ zca-js 2.4.0 src/sync/zproto (MIT License, Copyright (c) 2024 - 2025 RFS-ADRENO, truong9c2208, JustKemForFun),
// kèm phần sửa cho bản web Zalo 12/2026: __wbindgen_error_new, resolveRuntime, tham số cuối của zprotoSync2DecryptMetadata.
import crypto from "node:crypto";
import { ZaloSyncError } from "../Errors/ZaloSyncError.js";
import type { SyncHttp } from "./types.js";

/**
 * Zalo mã hóa dữ liệu "đồng bộ từ thiết bị khác" bằng thư viện riêng (libzproto), web tải về dưới dạng module
 * WebAssembly do wasm-bindgen sinh ra.
 *
 * File này tìm module đó trên chat.zalo.me, tải về và mở vài hàm mà luồng đồng bộ cần. SDK không đóng gói thứ gì của Zalo.
 */
const ZALO_WEB_URL = "https://chat.zalo.me/";
const REQUIRED_EXPORTS = [
    "memory",
    "__wbindgen_add_to_stack_pointer",
    "zprotoEd25519GenerateKeyPair",
    "zprotoed25519keypair_publicKey",
    "zprotoed25519keypair_privateKey",
    "__wbg_zprotoed25519keypair_free",
    "zprotoSync2DecryptMetadata",
    "zprotosyncmetadatadecrypted_sessionId",
    "zprotosyncmetadatadecrypted_plaintext",
    "zprotosyncmetadatadecrypted_senderIdentity",
    "zprotosyncmetadatadecrypted_sessionRecord",
    "__wbg_zprotosyncmetadatadecrypted_free",
    "zprotoSync2DecryptMessage",
    "zprotosyncmessagedecrypted_sessionId",
    "zprotosyncmessagedecrypted_plaintext",
    "__wbg_zprotosyncmessagedecrypted_free",
];

export type KeyPair = { publicKey: Uint8Array; privateKey: Uint8Array };

export type ZProto = {
    generateKeyPair(): KeyPair;
    decryptMetadata(
        ciphertext: Uint8Array,
        identityKey: KeyPair,
        ephemeralPrivateKey: Uint8Array,
    ): { sessionId: Uint8Array; plaintext: Uint8Array; senderIdentity: Uint8Array; sessionRecord: Uint8Array };
    decryptMessage(ciphertext: Uint8Array, sessionRecord: Uint8Array): { sessionId: Uint8Array; plaintext: Uint8Array };
};

type WasmFunction = (...args: number[]) => number;
type WasmExports = Record<string, WasmFunction> & { memory: WebAssembly.Memory };
// Hàm import nhận số (con trỏ, chỉ số trong bảng object) và trả về số / boolean / void
type ImportFunction = (...args: number[]) => unknown;

const unsupported = (detail: string) =>
    new ZaloSyncError(
        `Zalo's sync crypto module (libzproto) is not compatible with this version of zalo-api-sdk: ${detail}. ` +
            "Zalo probably shipped a new web build, please update zalo-api-sdk or report this issue.",
    );

/**
 * __wbindgen_export_N là tên rút gọn, thứ tự đổi theo từng bản build (bản 12/2026 đổi chỗ malloc / realloc / free).
 * Gọi nhầm sẽ hỏng bộ nhớ của module, nên nhận diện theo số tham số thay vì số thứ tự.
 */
function resolveRuntime(wasm: WasmExports) {
    const byArity = new Map<number, WasmFunction>();
    for (const [name, value] of Object.entries(wasm)) {
        if (!/^__wbindgen_export_\d+$/.test(name) || typeof value !== "function") continue;
        if (byArity.has(value.length)) throw unsupported(`ambiguous runtime export ${name}`);
        byArity.set(value.length, value);
    }
    const pick = (arity: number, role: string) => {
        const found = byArity.get(arity);
        if (!found) throw unsupported(`missing runtime export (${role})`);
        return found;
    };
    return {
        storeException: pick(1, "store exception"), // (idx)
        malloc: pick(2, "malloc"), // (len, align)
        free: pick(3, "free"), // (ptr, len, align)
    };
}

/**
 * Khởi tạo module wasm-bindgen: chuyển từ đoạn mã nối trong sync-v2-worker của Zalo, chỉ giữ phần luồng đồng bộ dùng.
 */
function instantiate(bytes: Uint8Array): ZProto {
    // gán sau khi khởi tạo module, các hàm import bên dưới dùng lại
    // eslint-disable-next-line prefer-const
    let wasm: WasmExports;
    // eslint-disable-next-line prefer-const
    let runtime: ReturnType<typeof resolveRuntime>;
    let lastPanic = "";

    // ---- bảng object JS dùng chung với module ----
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const heap: any[] = new Array(128).fill(undefined);
    heap.push(undefined, null, true, false);
    let heapNext = heap.length;
    const getObject = (idx: number) => heap[idx];
    const addHeapObject = (obj: unknown) => {
        if (heapNext === heap.length) heap.push(heap.length + 1);
        const idx = heapNext;
        heapNext = heap[idx];
        heap[idx] = obj;
        return idx;
    };
    const takeObject = (idx: number) => {
        const obj = getObject(idx);
        if (idx >= 132) {
            heap[idx] = heapNext;
            heapNext = idx;
        }
        return obj;
    };

    // ---- bộ nhớ ----
    const textDecoder = new TextDecoder("utf-8", { ignoreBOM: true, fatal: true });
    const textEncoder = new TextEncoder();
    const memU8 = () => new Uint8Array(wasm.memory.buffer);
    const memView = () => new DataView(wasm.memory.buffer);
    const getString = (ptr: number, len: number) => textDecoder.decode(memU8().subarray(ptr >>> 0, (ptr >>> 0) + len));
    let lastLength = 0;
    const passBytes = (data: Uint8Array) => {
        const ptr = runtime.malloc(data.length, 1) >>> 0;
        memU8().set(data, ptr);
        lastLength = data.length;
        return ptr;
    };
    const passString = (value: string) => passBytes(textEncoder.encode(value));
    const handleError = (fn: () => unknown) => {
        try {
            return fn();
        } catch (error) {
            runtime.storeException(addHeapObject(error));
            return undefined;
        }
    };

    const exact: Record<string, ImportFunction> = {
        __wbg_new_405e22f390576ce2: () => addHeapObject(new Object()),
        __wbg_new_78feb108b6472713: () => addHeapObject([]),
        __wbg_new_8a6f238a6ece86ea: () => addHeapObject(new Error()),
        __wbg_new_a12002a7f91c75be: (a) => addHeapObject(new Uint8Array(getObject(a))),
        __wbg_call_672a4d21634d4a24: (a, b) =>
            handleError(() => addHeapObject(Reflect.apply(getObject(a), getObject(b), []))),
        __wbg_call_7cccdd69e0791ae2: (a, b, c) =>
            handleError(() => addHeapObject(Reflect.apply(getObject(a), getObject(b), [getObject(c)]))),
        __wbg_set_3f1d0b984ed272ed: (a, b, c) => {
            getObject(a)[takeObject(b)] = takeObject(c);
        },
        __wbg_set_65595bdd868b3009: (a, b, c) => {
            getObject(a).set(getObject(b), c >>> 0);
        },
    };

    // các import mà tên (bỏ phần hash) không thể nhầm
    const byName: Record<string, ImportFunction> = {
        __wbg_apply: (a, b, c) =>
            handleError(() => addHeapObject(Reflect.apply(getObject(a), getObject(b), getObject(c)))),
        __wbg_buffer: (a) => addHeapObject(getObject(a).buffer),
        __wbg_crypto: (a) => addHeapObject(getObject(a).crypto),
        __wbg_msCrypto: (a) => addHeapObject(getObject(a).msCrypto),
        __wbg_error: (ptr, len) => {
            try {
                // console_error_panic_hook: giữ nội dung lại để gắn vào lỗi ném ra kế tiếp
                lastPanic = getString(ptr, len);
            } finally {
                runtime.free(ptr, len, 1);
            }
        },
        __wbg_getRandomValues: (a, b) =>
            handleError(() => {
                getObject(a).getRandomValues(getObject(b));
            }),
        __wbg_randomFillSync: (a, b) =>
            handleError(() => {
                getObject(a).randomFillSync(takeObject(b));
            }),
        __wbg_newnoargs: (ptr, len) => addHeapObject(new Function(getString(ptr, len))),
        __wbg_newwithbyteoffsetandlength: (a, b, c) => addHeapObject(new Uint8Array(getObject(a), b >>> 0, c >>> 0)),
        __wbg_newwithlength: (a) => addHeapObject(new Uint8Array(a >>> 0)),
        __wbg_node: (a) => addHeapObject(getObject(a).node),
        __wbg_process: (a) => addHeapObject(getObject(a).process),
        __wbg_versions: (a) => addHeapObject(getObject(a).versions),
        __wbg_push: (a, b) => getObject(a).push(getObject(b)),
        // module chỉ require "crypto" (để lấy randomFillSync)
        __wbg_require: () => handleError(() => addHeapObject(() => crypto)),
        __wbg_stack: (ret, a) => {
            const ptr = passString(String(getObject(a).stack));
            memView().setInt32(ret + 4, lastLength, true);
            memView().setInt32(ret + 0, ptr, true);
        },
        __wbg_static_accessor_GLOBAL: () => (typeof global === "undefined" ? 0 : addHeapObject(global)),
        __wbg_static_accessor_GLOBAL_THIS: () => addHeapObject(globalThis),
        __wbg_static_accessor_SELF: () => 0,
        __wbg_static_accessor_WINDOW: () => 0,
        __wbg_subarray: (a, b, c) => addHeapObject(getObject(a).subarray(b >>> 0, c >>> 0)),
        // bản web Zalo 12/2026 cần thêm hàm này (zca-js 2.4.0 chưa có)
        __wbindgen_error_new: (ptr, len) => addHeapObject(new Error(getString(ptr, len))),
        __wbindgen_is_function: (a) => typeof getObject(a) === "function",
        __wbindgen_is_object: (a) => typeof getObject(a) === "object" && getObject(a) !== null,
        __wbindgen_is_string: (a) => typeof getObject(a) === "string",
        __wbindgen_is_undefined: (a) => getObject(a) === undefined,
        __wbindgen_memory: () => addHeapObject(wasm.memory),
        __wbindgen_number_new: (a) => addHeapObject(a),
        __wbindgen_object_clone_ref: (a) => addHeapObject(getObject(a)),
        __wbindgen_object_drop_ref: (a) => {
            takeObject(a);
        },
        __wbindgen_string_new: (ptr, len) => addHeapObject(getString(ptr, len)),
        __wbindgen_throw: (ptr, len) => {
            throw new Error(getString(ptr, len));
        },
    };

    const module = new WebAssembly.Module(bytes as BufferSource);
    const imports: Record<string, Record<string, ImportFunction>> = {};
    for (const entry of WebAssembly.Module.imports(module)) {
        if (entry.kind !== "function") throw unsupported(`unexpected import ${entry.module}.${entry.name}`);
        const impl = exact[entry.name] ?? byName[entry.name] ?? byName[entry.name.replace(/_[0-9a-f]{16}$/, "")];
        if (!impl) throw unsupported(`unknown import ${entry.module}.${entry.name}`);
        (imports[entry.module] ??= {})[entry.name] = impl;
    }
    wasm = new WebAssembly.Instance(module, imports as WebAssembly.Imports).exports as unknown as WasmExports;
    for (const name of REQUIRED_EXPORTS) {
        if (!(name in wasm)) throw unsupported(`missing export ${name}`);
    }
    runtime = resolveRuntime(wasm);

    /** Gọi một hàm trả về `Result<pointer, JsValue>` qua vùng nhớ trên stack */
    const callForPointer = (fn: (retPtr: number) => void) => {
        const retPtr = wasm.__wbindgen_add_to_stack_pointer(-16);
        try {
            try {
                fn(retPtr);
            } catch (error) {
                // module dừng đột ngột (WebAssembly.RuntimeError), thường có thông báo panic trước đó
                const detail = lastPanic || (error instanceof Error ? error.message : String(error));
                lastPanic = "";
                throw new ZaloSyncError(`libzproto crashed: ${detail}`);
            }
            const view = memView();
            const value = view.getInt32(retPtr + 0, true);
            const error = view.getInt32(retPtr + 4, true);
            const isError = view.getInt32(retPtr + 8, true);
            if (isError) {
                const thrown = takeObject(error);
                let detail;
                if (thrown instanceof Error) detail = thrown.message;
                else if (typeof thrown === "object" && thrown !== null) detail = JSON.stringify(thrown);
                else detail = String(thrown);
                throw new ZaloSyncError(`libzproto error: ${detail}`);
            }
            return value >>> 0;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    };
    const readBytes = (getter: string, ptr: number): Uint8Array => takeObject(wasm[getter](ptr)).slice();

    return {
        generateKeyPair() {
            const ptr = callForPointer((ret) => wasm.zprotoEd25519GenerateKeyPair(ret));
            try {
                return {
                    publicKey: readBytes("zprotoed25519keypair_publicKey", ptr),
                    privateKey: readBytes("zprotoed25519keypair_privateKey", ptr),
                };
            } finally {
                wasm.__wbg_zprotoed25519keypair_free(ptr, 0);
            }
        },
        decryptMetadata(ciphertext, identityKey, ephemeralPrivateKey) {
            const ptr = callForPointer((ret) => {
                const p0 = passBytes(ciphertext);
                const l0 = lastLength;
                const p1 = passBytes(identityKey.publicKey);
                const l1 = lastLength;
                const p2 = passBytes(identityKey.privateKey);
                const l2 = lastLength;
                const p3 = passBytes(ephemeralPrivateKey);
                const l3 = lastLength;
                // hai cặp (ptr, len) cuối là tham số tùy chọn mà Zalo Web không truyền (trước 12/2026 chỉ có một cặp)
                wasm.zprotoSync2DecryptMetadata(ret, p0, l0, p1, l1, p2, l2, p3, l3, 0, 0, 0, 0);
            });
            try {
                return {
                    sessionId: readBytes("zprotosyncmetadatadecrypted_sessionId", ptr),
                    plaintext: readBytes("zprotosyncmetadatadecrypted_plaintext", ptr),
                    senderIdentity: readBytes("zprotosyncmetadatadecrypted_senderIdentity", ptr),
                    sessionRecord: readBytes("zprotosyncmetadatadecrypted_sessionRecord", ptr),
                };
            } finally {
                wasm.__wbg_zprotosyncmetadatadecrypted_free(ptr, 0);
            }
        },
        decryptMessage(ciphertext, sessionRecord) {
            const ptr = callForPointer((ret) => {
                const p0 = passBytes(ciphertext);
                const l0 = lastLength;
                const p1 = passBytes(sessionRecord);
                const l1 = lastLength;
                wasm.zprotoSync2DecryptMessage(ret, p0, l0, p1, l1);
            });
            try {
                return {
                    sessionId: readBytes("zprotosyncmessagedecrypted_sessionId", ptr),
                    plaintext: readBytes("zprotosyncmessagedecrypted_plaintext", ptr),
                };
            } finally {
                wasm.__wbg_zprotosyncmessagedecrypted_free(ptr, 0);
            }
        },
    };
}

const SCRIPT_HEADERS = {
    accept: "*/*",
    "sec-fetch-dest": "script",
    "sec-fetch-mode": "no-cors",
    "sec-fetch-site": "same-origin",
};

async function fetchOk(http: SyncHttp, url: string, headers: Record<string, string>) {
    const response = await http.request(url, { method: "GET", headers });
    if (!response.ok) throw new ZaloSyncError(`Failed to load ${url}: ${response.status} ${response.statusText}`);
    return response;
}

/** chat.zalo.me (html) -> sync-v2-worker.<hash>.js -> libs/libzproto_wasm_bg.<hash>.wasm */
async function findWasmUrl(http: SyncHttp) {
    const accept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
    const html = await (await fetchOk(http, ZALO_WEB_URL, { accept })).text();
    const workerName = html.match(/sync-v2-worker\.[0-9a-f]+\.js/)?.[0];
    if (!workerName) throw unsupported("cannot find the sync worker script on chat.zalo.me");

    const worker = await (await fetchOk(http, new URL(workerName, ZALO_WEB_URL).href, SCRIPT_HEADERS)).text();
    const wasmPath = worker.match(/libs\/libzproto_wasm_bg\.[0-9a-f]+\.wasm/)?.[0];
    if (!wasmPath) throw unsupported("cannot find the libzproto module in the sync worker script");
    return new URL(wasmPath, ZALO_WEB_URL).href;
}

let cached: ZProto | null = null;
let pending: Promise<ZProto> | null = null;

/** Tải (một lần mỗi tiến trình) và khởi tạo module libzproto của Zalo */
export async function loadZProto(http: SyncHttp): Promise<ZProto> {
    if (cached) return cached;
    if (pending) return pending;

    pending = (async () => {
        const url = await findWasmUrl(http);
        const bytes = new Uint8Array(await (await fetchOk(http, url, { accept: "*/*" })).arrayBuffer());
        cached = instantiate(bytes);
        http.logger.verbose("Loaded libzproto from", url);
        return cached;
    })();

    try {
        return await pending;
    } finally {
        pending = null;
    }
}
