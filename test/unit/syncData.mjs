/** Bộ mã hóa dữ liệu đồng bộ (protobuf, zstd) để đóng vai điện thoại trong test */

function varint(value) {
    let rest = BigInt.asUintN(64, BigInt(value));
    const out = [];
    do {
        const byte = Number(rest & 0x7fn);
        rest >>= 7n;
        out.push(rest ? byte | 0x80 : byte);
    } while (rest);
    return Buffer.from(out);
}

/** fields: [[số trường, giá trị]]; chuỗi / Buffer -> length-delimited, số / bool -> varint, mảng lồng -> message con */
export function encodeProto(fields) {
    return Buffer.concat(
        fields.flatMap(([number, value]) => {
            if (value === undefined) return [];
            const body = Array.isArray(value)
                ? encodeProto(value)
                : typeof value === "string"
                  ? Buffer.from(value)
                  : value;
            if (body instanceof Uint8Array) return [varint((number << 3) | 2), varint(body.length), body];
            return [varint(number << 3), varint(body)];
        }),
    );
}

export const encodeConversations = (conversations) =>
    encodeProto([
        [1, 1],
        ...conversations.map((c) => [
            2,
            [
                [1, c.convId],
                [2, c.convType],
                [3, c.respondedByMe ? 1 : 0],
                [4, c.lastTs],
                [5, BigInt(c.lastGlobalId ?? 0)],
                [6, BigInt(c.lastClientId ?? 0)],
            ],
        ]),
    ]);

const encodeMeta = (meta) => [
    ...(meta.attachs ?? []).map((a) => [
        1,
        [
            [3, a.action],
            [5, a.title],
            [6, a.href],
            [9, a.catId],
        ],
    ]),
    ...(meta.mentions ?? []).map((m) => [
        2,
        [
            [1, m.uid],
            [2, m.pos],
            [3, m.len],
            [4, m.type],
        ],
    ]),
    ...(meta.quote
        ? [
              [
                  4,
                  [
                      [2, meta.quote.ownerId],
                      [3, meta.quote.ts],
                      [6, BigInt(meta.quote.globalMsgId ?? 0)],
                      [7, meta.quote.msg],
                  ],
              ],
          ]
        : []),
];

export const encodeMessages = (partitions) =>
    encodeProto([
        [1, 1],
        ...partitions.map(({ id, messages }) => [
            2,
            [
                [1, id],
                ...messages.map((m) => [
                    2,
                    [
                        [1, m.senderId],
                        [2, BigInt(m.clientId ?? 0)],
                        [3, m.msgStatus ?? 4],
                        [4, m.msgType ?? 0],
                        [5, m.timestamp],
                        [6, BigInt(m.globalId ?? 0)],
                        [7, m.content ?? ""],
                        [8, m.meta && encodeMeta(m.meta)],
                    ],
                ]),
            ],
        ]),
    ]);

/** Khung zstd hợp lệ, khối thô (không nén): Node.js cũ không có hàm nén zstd */
export function zstdStore(data) {
    const header = Buffer.alloc(9);
    header.writeUInt32LE(0xfd2fb528, 0);
    header[4] = 0xa0; // single segment, kích thước 4 byte
    header.writeUInt32LE(data.length, 5);
    const block = Buffer.alloc(3);
    block.writeUIntLE((data.length << 3) | 1, 0, 3);
    return Buffer.concat([header, block, data]);
}
