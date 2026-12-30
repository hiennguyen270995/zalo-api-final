import assert from "node:assert/strict";
import test from "node:test";
import { decodeConversationChunk, decodeMessageChunk } from "../../dist/sync/proto.js";
import { zstdDecompress } from "../../dist/sync/zstd.js";
import { encodeConversations, encodeMessages, encodeProto, zstdStore } from "./syncData.mjs";

const text = (data) => Buffer.from(data).toString("utf8");

test("zstd: giải được dữ liệu nén thật và khối thô", () => {
    const compressed = Buffer.from("KLUv/WCAAb0AAIBYaW4gY2jDoG8gWmFsbyEgAQDaTDWX", "base64");
    assert.equal(text(zstdDecompress(compressed)), "Xin chào Zalo! ".repeat(40));
    assert.equal(text(zstdDecompress(zstdStore(Buffer.from("tin nhắn")))), "tin nhắn");
});

test("proto: đọc hội thoại, giữ nguyên id 64 bit", () => {
    const { platform, conversations } = decodeConversationChunk(
        encodeConversations([
            {
                convId: "n1",
                convType: 2,
                respondedByMe: true,
                lastTs: 1767000000123,
                lastGlobalId: "18446744073709551615",
                lastClientId: "9007199254740993",
            },
        ]),
    );
    assert.equal(platform, 1);
    assert.deepEqual(conversations, [
        {
            convId: "n1",
            convType: 2,
            respondedByMe: true,
            lastTs: 1767000000123,
            lastGlobalId: "18446744073709551615",
            lastClientId: "9007199254740993",
        },
    ]);
});

test("proto: đọc tin kèm tệp, tag, trích dẫn; số âm và giá trị mặc định", () => {
    const chunk = encodeMessages([
        {
            id: "group/n1",
            messages: [
                {
                    senderId: "s1",
                    clientId: "77",
                    globalId: "-5",
                    timestamp: 10,
                    msgType: -1,
                    content: "xin chào",
                    meta: {
                        attachs: [{ title: "ảnh", href: "https://x", catId: -3 }],
                        mentions: [{ uid: "-1", pos: 1, len: 4, type: 1 }],
                        quote: { ownerId: "s2", ts: 9, globalMsgId: "123", msg: "cũ" },
                    },
                },
                { senderId: "s2", timestamp: 11 },
            ],
        },
    ]);
    const [{ id, messages }] = decodeMessageChunk(chunk).partitions;
    assert.equal(id, "group/n1");
    assert.equal(messages[0].globalId, "-5");
    assert.equal(messages[0].msgType, -1);
    assert.equal(messages[0].content, "xin chào");
    assert.deepEqual(messages[0].meta.attachs, [{ title: "ảnh", href: "https://x", catId: -3 }]);
    assert.deepEqual(messages[0].meta.mentions, [{ uid: "-1", pos: 1, len: 4, type: 1 }]);
    assert.equal(messages[0].meta.quote.ownerId, "s2");
    assert.equal(messages[0].meta.quote.cliMsgId, "0");
    assert.equal(messages[1].globalId, "0");
    assert.equal(messages[1].meta, undefined);
});

test("proto: bỏ qua trường lạ, báo lỗi khi dữ liệu bị cắt hoặc sai", () => {
    const known = encodeConversations([{ convId: "n1", convType: 1, lastTs: 1 }]);
    const unknown = Buffer.concat([
        encodeProto([
            [90, "mới"],
            [91, 5],
        ]),
        known,
    ]);
    assert.equal(decodeConversationChunk(unknown).conversations[0].convId, "n1");
    assert.throws(() => decodeConversationChunk(known.subarray(0, -1)), {
        name: "ZaloSyncError",
        message: /truncated/,
    });
    assert.throws(() => decodeConversationChunk(Buffer.alloc(12, 0xff)), /varint too long/);
    assert.throws(() => decodeConversationChunk(Buffer.from([(20 << 3) | 7, 1])), /unsupported wire type/);
});
