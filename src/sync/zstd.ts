import zlib from "node:zlib";
import { decompress } from "fzstd";

type ZstdZlib = { zstdDecompressSync?: (data: Uint8Array) => Uint8Array };

/** node:zlib giải được zstd từ Node.js 22.15 / 23.8; bản cũ hơn dùng fzstd (JS thuần) */
export function zstdDecompress(data: Uint8Array): Uint8Array {
    const native = (zlib as unknown as ZstdZlib).zstdDecompressSync;
    return typeof native === "function" ? native(data) : decompress(data);
}
