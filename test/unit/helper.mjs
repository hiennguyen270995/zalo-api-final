/**
 * Khung test không gọi Zalo: dựng API thật (bản build ESM và CJS), chỉ giả tầng fetch (ctx.options.polyfill).
 * Tham số gửi đi được giải mã AES thật, kết quả trả về được mã hóa AES như máy chủ Zalo.
 */
import { createRequire } from "node:module";
import { CookieJar } from "tough-cookie";
import * as esm from "../../dist/index.js";
import { decodeAES, encodeAES } from "../../dist/utils.js";

const cjs = createRequire(import.meta.url)("../../dist/cjs/index.cjs");

export const builds = { esm, cjs };

const SECRET_KEY = Buffer.from("0123456789abcdef").toString("base64");

/** Mọi service đều có URL https://<tên>.test, trừ các tên trong `missing` */
function serviceMap(missing) {
    return new Proxy(
        {},
        {
            get: (_, name) => {
                if (typeof name !== "string" || missing.includes(name)) return undefined;
                return [`https://${name.replaceAll("_", "-")}.test`];
            },
        },
    );
}

/**
 * @param sdk bản build (builds.esm / builds.cjs)
 * @param fetch (url, options) => Response | undefined: tự trả lời một số địa chỉ, không ghi vào requests
 * @param reply dữ liệu Zalo trả, hoặc { error: { code, message } }, hoặc { status } để giả lỗi HTTP
 */
export function createApi(
    sdk,
    { reply = {}, language = "vi", missing = [], fetch: route = null, wsUrl = "wss://ws.test" } = {},
) {
    const requests = [];
    const ctx = {
        uid: "my-uid",
        imei: "imei-1",
        cookie: new CookieJar(),
        userAgent: "test-agent",
        language,
        secretKey: SECRET_KEY,
        API_TYPE: 30,
        API_VERSION: 665,
        uploadCallbacks: new Map(),
        settings: {
            features: {
                socket: { retries: {}, ping_interval: 60000, close_and_retry_codes: [], rotate_error_codes: [] },
            },
        },
        options: {
            selfListen: false,
            checkUpdate: false,
            logging: false,
            polyfill: async (url, options) => {
                const routed = await route?.(url, options);
                if (routed) return routed;
                requests.push(parseRequest(url, options));
                if (reply?.status) return new Response("", { status: reply.status });
                const body = reply?.error
                    ? { error_code: reply.error.code, error_message: reply.error.message }
                    : {
                          error_code: 0,
                          error_message: "",
                          data: encodeAES(
                              SECRET_KEY,
                              JSON.stringify({ error_code: 0, error_message: "", data: reply }),
                          ),
                      };
                return new Response(JSON.stringify(body), { status: 200 });
            },
        },
    };
    const api = new sdk.API(ctx, serviceMap(missing), [wsUrl]);
    return { api, requests };
}

/** Trả lời /api/gid/decrypt đúng dạng thật của Zalo: { data: { [id mã hóa]: id thật } } */
export function gidResponse(url, resolve) {
    const { params } = parseRequest(url);
    const data = { data: resolve(JSON.parse(params.globalUids)) };
    const body = encodeAES(SECRET_KEY, JSON.stringify({ error_code: 0, error_message: "", data }));
    return new Response(JSON.stringify({ error_code: 0, error_message: "", data: body }));
}

function parseRequest(rawUrl, options = {}) {
    const url = new URL(rawUrl);
    const method = options.method ?? "GET";
    const encrypted = method === "POST" ? options.body?.get("params") : url.searchParams.get("params");
    return {
        method,
        url: url.origin + url.pathname,
        query: Object.fromEntries([...url.searchParams].filter(([key]) => key !== "params")),
        params: encrypted ? JSON.parse(decodeAES(SECRET_KEY, encrypted)) : null,
    };
}
