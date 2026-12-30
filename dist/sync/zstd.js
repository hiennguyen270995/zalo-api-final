import zlib from "node:zlib";
import { decompress } from "fzstd";
/** node:zlib giải được zstd từ Node.js 22.15 / 23.8; bản cũ hơn dùng fzstd (JS thuần) */
export function zstdDecompress(data) {
    const native = zlib.zstdDecompressSync;
    return typeof native === "function" ? native(data) : decompress(data);
}
