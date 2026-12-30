'use strict';

var ZaloSyncError = require('../Errors/ZaloSyncError.cjs');

// Chuyển từ zca-js 2.4.0 src/sync/proto (MIT License, Copyright (c) 2024 - 2025 RFS-ADRENO, truong9c2208, JustKemForFun).
/**
 * Bộ đọc protobuf tối thiểu cho hai message `SyncChunk` của giao thức đồng bộ v2
 * (`proto.Sync2.Conversation.SyncChunk` và `proto.Sync2.Message.SyncChunk`).
 *
 * Số nguyên 64 bit (id) trả về dạng chuỗi.
 */
exports.SyncConversationType = void 0;
(function (SyncConversationType) {
    SyncConversationType[SyncConversationType["Unspecified"] = 0] = "Unspecified";
    SyncConversationType[SyncConversationType["OneOne"] = 1] = "OneOne";
    SyncConversationType[SyncConversationType["Group"] = 2] = "Group";
})(exports.SyncConversationType || (exports.SyncConversationType = {}));
exports.SyncMessageStatus = void 0;
(function (SyncMessageStatus) {
    SyncMessageStatus[SyncMessageStatus["Unspecified"] = 0] = "Unspecified";
    SyncMessageStatus[SyncMessageStatus["Fail"] = 1] = "Fail";
    SyncMessageStatus[SyncMessageStatus["Sending"] = 2] = "Sending";
    SyncMessageStatus[SyncMessageStatus["Sent"] = 3] = "Sent";
    SyncMessageStatus[SyncMessageStatus["Received"] = 4] = "Received";
    SyncMessageStatus[SyncMessageStatus["Seen"] = 5] = "Seen";
})(exports.SyncMessageStatus || (exports.SyncMessageStatus = {}));
const textDecoder = new TextDecoder("utf-8");
class Reader {
    constructor(buf) {
        this.buf = buf;
        this.pos = 0;
    }
    get done() {
        return this.pos >= this.buf.length;
    }
    varint() {
        let result = BigInt(0);
        let shift = BigInt(0);
        for (;;) {
            if (this.pos >= this.buf.length)
                throw new ZaloSyncError.ZaloSyncError("Malformed sync data: truncated varint");
            const byte = this.buf[this.pos++];
            result |= BigInt(byte & 0x7f) << shift;
            if ((byte & 0x80) === 0)
                return result;
            shift += BigInt(7);
            if (shift > BigInt(63))
                throw new ZaloSyncError.ZaloSyncError("Malformed sync data: varint too long");
        }
    }
    bytes() {
        const length = Number(this.varint());
        const end = this.pos + length;
        if (end > this.buf.length)
            throw new ZaloSyncError.ZaloSyncError("Malformed sync data: truncated field");
        const slice = this.buf.subarray(this.pos, end);
        this.pos = end;
        return slice;
    }
    skip(wireType) {
        if (wireType === 0)
            this.varint();
        else if (wireType === 1)
            this.pos += 8;
        else if (wireType === 2)
            this.bytes();
        else if (wireType === 5)
            this.pos += 4;
        else
            throw new ZaloSyncError.ZaloSyncError(`Malformed sync data: unsupported wire type ${wireType}`);
    }
}
function readScalar(reader, kind) {
    if (kind === "string")
        return textDecoder.decode(reader.bytes());
    const raw = reader.varint();
    if (kind === "bool")
        return raw !== BigInt(0);
    if (kind === "uint64")
        return raw.toString();
    if (kind === "int64")
        return BigInt.asIntN(64, raw).toString();
    if (kind === "int32")
        return Number(BigInt.asIntN(32, raw));
    return Number(raw); // mốc thời gian và enum, luôn nằm trong khoảng số nguyên an toàn
}
function decode(schema, buf) {
    const reader = new Reader(buf);
    const out = schema.defaults();
    while (!reader.done) {
        const tag = Number(reader.varint());
        const field = schema.fields[tag >>> 3];
        if (!field) {
            reader.skip(tag & 7);
            continue;
        }
        const value = typeof field.kind === "object" ? decode(field.kind, reader.bytes()) : readScalar(reader, field.kind);
        if (field.repeated)
            out[field.name].push(value);
        else
            out[field.name] = value;
    }
    return out;
}
const ConversationSchema = {
    fields: {
        1: { name: "convId", kind: "string" },
        2: { name: "convType", kind: "number" },
        3: { name: "respondedByMe", kind: "bool" },
        4: { name: "lastTs", kind: "number" },
        5: { name: "lastGlobalId", kind: "uint64" },
        6: { name: "lastClientId", kind: "uint64" },
    },
    defaults: () => ({
        convId: "",
        convType: 0,
        respondedByMe: false,
        lastTs: 0,
        lastGlobalId: "0",
        lastClientId: "0",
    }),
};
const ConversationChunkSchema = {
    fields: {
        1: { name: "platform", kind: "number" },
        2: { name: "conversations", kind: ConversationSchema, repeated: true },
    },
    defaults: () => ({ platform: 0, conversations: [] }),
};
const AttachSchema = {
    fields: {
        1: { name: "type", kind: "string" },
        2: { name: "extInfo", kind: "string" },
        3: { name: "action", kind: "string" },
        4: { name: "params", kind: "string" },
        5: { name: "title", kind: "string" },
        6: { name: "href", kind: "string" },
        7: { name: "thumb", kind: "string" },
        8: { name: "description", kind: "string" },
        9: { name: "catId", kind: "int32" },
        10: { name: "id", kind: "int32" },
        11: { name: "childNumber", kind: "int32" },
        12: { name: "remains", kind: "string" },
        13: { name: "zinstantData", kind: "string" },
        14: { name: "zinstantMsg", kind: "string" },
    },
    defaults: () => ({}),
};
const MentionSchema = {
    fields: {
        1: { name: "uid", kind: "string" },
        2: { name: "pos", kind: "int32" },
        3: { name: "len", kind: "int32" },
        4: { name: "type", kind: "int32" },
    },
    defaults: () => ({ uid: "", pos: 0, len: 0, type: 0 }),
};
const ReferenceSchema = {
    fields: {
        1: { name: "type", kind: "int32" },
        2: { name: "data", kind: "string" },
    },
    defaults: () => ({ type: 0, data: "" }),
};
const QuoteSchema = {
    fields: {
        1: { name: "attach", kind: "string" },
        2: { name: "ownerId", kind: "string" },
        3: { name: "ts", kind: "number" },
        4: { name: "fromD", kind: "string" },
        5: { name: "cliMsgId", kind: "uint64" },
        6: { name: "globalMsgId", kind: "uint64" },
        7: { name: "msg", kind: "string" },
        8: { name: "cliMsgType", kind: "int32" },
        9: { name: "ttl", kind: "number" },
        10: { name: "partialQuote", kind: "string" },
    },
    defaults: () => ({
        attach: "",
        ownerId: "",
        ts: 0,
        fromD: "",
        cliMsgId: "0",
        globalMsgId: "0",
        msg: "",
        cliMsgType: 0,
    }),
};
const PropertiesSchema = {
    fields: {
        1: { name: "size", kind: "int32" },
        2: { name: "color", kind: "int32" },
        3: { name: "type", kind: "int32" },
        4: { name: "subType", kind: "int32" },
        5: { name: "ext", kind: "string" },
    },
    defaults: () => ({}),
};
const MetaSchema = {
    fields: {
        1: { name: "attachs", kind: AttachSchema, repeated: true },
        2: { name: "mentions", kind: MentionSchema, repeated: true },
        3: { name: "reference", kind: ReferenceSchema },
        4: { name: "quote", kind: QuoteSchema },
        5: { name: "property", kind: PropertiesSchema },
        6: { name: "ttl", kind: "number" },
    },
    defaults: () => ({ attachs: [], mentions: [] }),
};
const MessageSchema = {
    fields: {
        1: { name: "senderId", kind: "string" },
        2: { name: "clientId", kind: "uint64" },
        3: { name: "msgStatus", kind: "number" },
        4: { name: "msgType", kind: "int32" },
        5: { name: "timestamp", kind: "number" },
        6: { name: "globalId", kind: "int64" },
        7: { name: "content", kind: "string" },
        8: { name: "meta", kind: MetaSchema },
    },
    defaults: () => ({
        senderId: "",
        clientId: "0",
        msgStatus: 0,
        msgType: 0,
        timestamp: 0,
        globalId: "0",
        content: "",
    }),
};
const PartitionSchema = {
    fields: {
        1: { name: "id", kind: "string" },
        2: { name: "messages", kind: MessageSchema, repeated: true },
    },
    defaults: () => ({ id: "", messages: [] }),
};
const MessageChunkSchema = {
    fields: {
        1: { name: "platform", kind: "number" },
        2: { name: "partitions", kind: PartitionSchema, repeated: true },
    },
    defaults: () => ({ platform: 0, partitions: [] }),
};
function decodeConversationChunk(data) {
    return decode(ConversationChunkSchema, data);
}
function decodeMessageChunk(data) {
    return decode(MessageChunkSchema, data);
}

exports.decodeConversationChunk = decodeConversationChunk;
exports.decodeMessageChunk = decodeMessageChunk;
