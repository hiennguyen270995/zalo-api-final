'use strict';

var zlib = require('node:zlib');
var fzstd = require('fzstd');

/** node:zlib giải được zstd từ Node.js 22.15 / 23.8; bản cũ hơn dùng fzstd (JS thuần) */
function zstdDecompress(data) {
    const native = zlib.zstdDecompressSync;
    return typeof native === "function" ? native(data) : fzstd.decompress(data);
}

exports.zstdDecompress = zstdDecompress;
