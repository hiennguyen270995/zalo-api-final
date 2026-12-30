/**
 * Bộ đọc protobuf tối thiểu cho hai message `SyncChunk` của giao thức đồng bộ v2
 * (`proto.Sync2.Conversation.SyncChunk` và `proto.Sync2.Message.SyncChunk`).
 *
 * Số nguyên 64 bit (id) trả về dạng chuỗi.
 */
export declare enum SyncConversationType {
    Unspecified = 0,
    OneOne = 1,
    Group = 2
}
export declare enum SyncMessageStatus {
    Unspecified = 0,
    Fail = 1,
    Sending = 2,
    Sent = 3,
    Received = 4,
    Seen = 5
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
export type SyncMention = {
    uid: string;
    pos: number;
    len: number;
    type: number;
};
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
    reference?: {
        type: number;
        data: string;
    };
    quote?: SyncQuote;
    property?: {
        size?: number;
        color?: number;
        type?: number;
        subType?: number;
        ext?: string;
    };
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
export type ProtoConversationChunk = {
    platform: number;
    conversations: ProtoConversation[];
};
export type ProtoMessageChunk = {
    platform: number;
    partitions: {
        id: string;
        messages: ProtoMessage[];
    }[];
};
export declare function decodeConversationChunk(data: Uint8Array): ProtoConversationChunk;
export declare function decodeMessageChunk(data: Uint8Array): ProtoMessageChunk;
