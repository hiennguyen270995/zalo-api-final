// Chuyển từ zca-js 2.4.0 src/sync/proto (MIT License, Copyright (c) 2024 - 2025 RFS-ADRENO, truong9c2208, JustKemForFun).
import { ZaloSyncError } from "../Errors/ZaloSyncError.js";

/**
 * Bộ đọc protobuf tối thiểu cho hai message `SyncChunk` của giao thức đồng bộ v2
 * (`proto.Sync2.Conversation.SyncChunk` và `proto.Sync2.Message.SyncChunk`).
 *
 * Số nguyên 64 bit (id) trả về dạng chuỗi.
 */
export enum SyncConversationType {
    Unspecified = 0,
    OneOne = 1,
    Group = 2,
}

export enum SyncMessageStatus {
    Unspecified = 0,
    Fail = 1,
    Sending = 2,
    Sent = 3,
    Received = 4,
    Seen = 5,
}

export type SyncAttach = {
    type?: string;
    extInfo?: string;
    action?: string;
    params?: string;
    title?: string;
    href?: string;
    thumb?: string;
    description?: string;
    catId?: number;
    id?: number;
    childNumber?: number;
    remains?: string;
    zinstantData?: string;
    zinstantMsg?: string;
};

export type SyncMention = { uid: string; pos: number; len: number; type: number };

export type SyncQuote = {
    attach: string;
    ownerId: string;
    ts: number;
    fromD: string;
    cliMsgId: string;
    globalMsgId: string;
    msg: string;
    cliMsgType: number;
    ttl?: number;
    partialQuote?: string;
};

export type SyncMessageMeta = {
    attachs: SyncAttach[];
    mentions: SyncMention[];
    reference?: { type: number; data: string };
    quote?: SyncQuote;
    property?: { size?: number; color?: number; type?: number; subType?: number; ext?: string };
    ttl?: number;
};

export type ProtoConversation = {
    convId: string;
    convType: SyncConversationType;
    respondedByMe: boolean;
    lastTs: number;
    lastGlobalId: string;
    lastClientId: string;
};

export type ProtoMessage = {
    senderId: string;
    clientId: string;
    msgStatus: SyncMessageStatus;
    msgType: number;
    timestamp: number;
    globalId: string;
    content: string;
    meta?: SyncMessageMeta;
};

export type ProtoConversationChunk = { platform: number; conversations: ProtoConversation[] };
export type ProtoMessageChunk = { platform: number; partitions: { id: string; messages: ProtoMessage[] }[] };

type ScalarKind = "string" | "number" | "bool" | "uint64" | "int64" | "int32";
type Field = { name: string; kind: ScalarKind | Schema; repeated?: boolean };
type Schema = { fields: Record<number, Field>; defaults: () => Record<string, unknown> };

const textDecoder = new TextDecoder("utf-8");

class Reader {
    private pos = 0;

    constructor(private buf: Uint8Array) {}

    get done() {
        return this.pos >= this.buf.length;
    }

    varint(): bigint {
        let result = BigInt(0);
        let shift = BigInt(0);
        for (;;) {
            if (this.pos >= this.buf.length) throw new ZaloSyncError("Malformed sync data: truncated varint");
            const byte = this.buf[this.pos++];
            result |= BigInt(byte & 0x7f) << shift;
            if ((byte & 0x80) === 0) return result;
            shift += BigInt(7);
            if (shift > BigInt(63)) throw new ZaloSyncError("Malformed sync data: varint too long");
        }
    }

    bytes(): Uint8Array {
        const length = Number(this.varint());
        const end = this.pos + length;
        if (end > this.buf.length) throw new ZaloSyncError("Malformed sync data: truncated field");
        const slice = this.buf.subarray(this.pos, end);
        this.pos = end;
        return slice;
    }

    skip(wireType: number) {
        if (wireType === 0) this.varint();
        else if (wireType === 1) this.pos += 8;
        else if (wireType === 2) this.bytes();
        else if (wireType === 5) this.pos += 4;
        else throw new ZaloSyncError(`Malformed sync data: unsupported wire type ${wireType}`);
    }
}

function readScalar(reader: Reader, kind: ScalarKind) {
    if (kind === "string") return textDecoder.decode(reader.bytes());
    const raw = reader.varint();
    if (kind === "bool") return raw !== BigInt(0);
    if (kind === "uint64") return raw.toString();
    if (kind === "int64") return BigInt.asIntN(64, raw).toString();
    if (kind === "int32") return Number(BigInt.asIntN(32, raw));
    return Number(raw); // mốc thời gian và enum, luôn nằm trong khoảng số nguyên an toàn
}

function decode(schema: Schema, buf: Uint8Array): Record<string, unknown> {
    const reader = new Reader(buf);
    const out = schema.defaults();
    while (!reader.done) {
        const tag = Number(reader.varint());
        const field = schema.fields[tag >>> 3];
        if (!field) {
            reader.skip(tag & 7);
            continue;
        }
        const value =
            typeof field.kind === "object" ? decode(field.kind, reader.bytes()) : readScalar(reader, field.kind);
        if (field.repeated) (out[field.name] as unknown[]).push(value);
        else out[field.name] = value;
    }
    return out;
}

const ConversationSchema: Schema = {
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

const ConversationChunkSchema: Schema = {
    fields: {
        1: { name: "platform", kind: "number" },
        2: { name: "conversations", kind: ConversationSchema, repeated: true },
    },
    defaults: () => ({ platform: 0, conversations: [] }),
};

const AttachSchema: Schema = {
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

const MentionSchema: Schema = {
    fields: {
        1: { name: "uid", kind: "string" },
        2: { name: "pos", kind: "int32" },
        3: { name: "len", kind: "int32" },
        4: { name: "type", kind: "int32" },
    },
    defaults: () => ({ uid: "", pos: 0, len: 0, type: 0 }),
};

const ReferenceSchema: Schema = {
    fields: {
        1: { name: "type", kind: "int32" },
        2: { name: "data", kind: "string" },
    },
    defaults: () => ({ type: 0, data: "" }),
};

const QuoteSchema: Schema = {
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

const PropertiesSchema: Schema = {
    fields: {
        1: { name: "size", kind: "int32" },
        2: { name: "color", kind: "int32" },
        3: { name: "type", kind: "int32" },
        4: { name: "subType", kind: "int32" },
        5: { name: "ext", kind: "string" },
    },
    defaults: () => ({}),
};

const MetaSchema: Schema = {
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

const MessageSchema: Schema = {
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

const PartitionSchema: Schema = {
    fields: {
        1: { name: "id", kind: "string" },
        2: { name: "messages", kind: MessageSchema, repeated: true },
    },
    defaults: () => ({ id: "", messages: [] }),
};

const MessageChunkSchema: Schema = {
    fields: {
        1: { name: "platform", kind: "number" },
        2: { name: "partitions", kind: PartitionSchema, repeated: true },
    },
    defaults: () => ({ platform: 0, partitions: [] }),
};

export function decodeConversationChunk(data: Uint8Array) {
    return decode(ConversationChunkSchema, data) as ProtoConversationChunk;
}

export function decodeMessageChunk(data: Uint8Array) {
    return decode(MessageChunkSchema, data) as ProtoMessageChunk;
}
