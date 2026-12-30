import { SyncErrorCode, ZaloSyncError } from "../Errors/ZaloSyncError.js";
import { ThreadType } from "../models/Enum.js";
import { createSyncChannel } from "../sync/channel.js";
import {
    decodeConversationChunk,
    decodeMessageChunk,
    SyncConversationType,
    type ProtoConversation,
    type ProtoMessage,
    type SyncMessageMeta,
    type SyncMessageStatus,
} from "../sync/proto.js";
import {
    cancelledError,
    runSyncSession,
    SyncTaskPriority,
    type SyncDeviceStatus,
    type SyncPartitionError,
    type SyncRequest,
} from "../sync/session.js";
import { loadZProto } from "../sync/zproto.js";
import { apiFactory } from "../utils.js";

export type SyncedMessage = {
    /** "0" when the phone does not know the server ID, use cliMsgId instead */
    msgId: string;
    cliMsgId: string;
    /** null when Zalo cannot resolve the sender */
    uidFrom: string | null;
    /** Milliseconds */
    ts: number;
    /** Numeric message type of the sync protocol, 0 is text */
    msgType: number;
    status: SyncMessageStatus;
    /** Empty for most media messages, see meta.attachs */
    content: string;
    meta?: SyncMessageMeta;
};

export type SyncedConversation = {
    /** User ID / group ID, null when Zalo cannot resolve it */
    threadId: string | null;
    type: ThreadType;
    lastTs: number;
    lastMsgId: string;
    lastCliMsgId: string;
    respondedByMe: boolean;
    /** ID of the conversation in the sync protocol, matches `errors[].partition` */
    partition: string;
    /** Oldest first */
    messages: SyncedMessage[];
};

export type SyncMessagesProgress =
    /** Zalo accepted a request and forwarded it to the phone */
    | { type: "request_accepted" }
    | { type: "device_status"; status: SyncDeviceStatus }
    | { type: "conversations"; total: number }
    | { type: "messages"; conversations: number; totalConversations: number; messages: number }
    | {
          type: "resuming";
          attempt: number;
          maxResumes: number;
          request: SyncRequest["type"];
          reason: string;
      }
    | { type: "resumed"; attempt: number; request: SyncRequest["type"] };

export type SyncMessagesFromPhoneOptions = {
    /** Only messages from this time on, in milliseconds. Default: the start of the day 14 days ago */
    from?: number;
    /** Name shown on the phone's confirmation prompt. Default: "Chrome - Windows" */
    deviceName?: string;
    /** How long to wait for the phone to answer / the user to confirm, in milliseconds. Default: 120000 */
    confirmTimeout?: number;
    /** How long to wait between two batches of data, in milliseconds. Default: 30000 */
    batchTimeout?: number;
    /** false: only get the conversation list. Default: true */
    messages?: boolean;
    /** Pause before each request, in milliseconds: Zalo closes the websocket when requests come too fast. Default: 2500 */
    requestGapMs?: number;
    onProgress?: (progress: SyncMessagesProgress) => void;
    /**
     * Receives each batch (at most 30 conversations) as soon as it arrives, to store it right away.
     * The conversations of the final result then have no messages.
     */
    onBatch?: (conversations: SyncedConversation[]) => unknown;
    /**
     * Called when the websocket closes midway: wait until the listener is connected again.
     * The unfinished request is then sent again with the same key, so the phone does not ask for confirmation again.
     * Without it, a closed connection rejects with SyncErrorCode.ConnectionClosed.
     */
    reconnect?: () => unknown;
    /** Default: 3 */
    maxResumes?: number;
    /** Return true to stop before the next request, keeping what was received */
    shouldStop?: () => boolean;
    /** Awaited before each request, resolve when the sync may continue (true: stop) */
    waitIfPaused?: () => unknown;
    /** Stop immediately, rejects with SyncErrorCode.Cancelled when a request is running */
    signal?: AbortSignal | null;
};

export type SyncMessagesFromPhoneResponse = {
    /** Most recent first */
    conversations: SyncedConversation[];
    /** Conversations that the phone failed to send */
    errors: SyncPartitionError[];
    /** Number of times the sync resumed after a closed connection */
    resumes: number;
};

const UNLIMITED = 2147483647;
/** Zalo Web không bao giờ hỏi quá 30 hội thoại một lần */
const MAX_QUERIES_PER_REQUEST = 30;
const REQUEST_GAP_MS = 2500;
const MAX_RESUMES = 3;
const GID_DECRYPT_CHUNK = 50;
/** uid của mention @All */
const MENTION_ALL_UID = "-1";

const partitionOf = (conversation: ProtoConversation) =>
    `${conversation.convType === SyncConversationType.Group ? "group" : "oneone"}/${conversation.convId}`;

function defaultFrom() {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - 14);
    return date.getTime();
}

function abortableSleep(ms: number, signal?: AbortSignal | null) {
    return new Promise<void>((resolve) => {
        if (signal?.aborted) return resolve();
        const done = () => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", done);
            resolve();
        };
        const timer = setTimeout(done, ms);
        signal?.addEventListener("abort", done, { once: true });
    });
}

type PartitionMessages = Map<string, Map<string, ProtoMessage>>;

export const syncMessagesFromPhoneFactory = apiFactory<SyncMessagesFromPhoneResponse>()((api, ctx, utils) => {
    /**
     * Get conversations and messages stored on the PHONE (the "sync messages" button of Zalo Web).
     *
     * The phone must be online and its user must accept the request. Runs on the websocket of `api.listener`,
     * which must be started and connected.
     *
     * @param options Options
     *
     * @throws {ZaloSyncError} When the listener is not connected, the phone is offline, busy or rejects the request
     * @throws {ZaloApiError}
     */
    return async function syncMessagesFromPhone(
        options: SyncMessagesFromPhoneOptions = {},
    ): Promise<SyncMessagesFromPhoneResponse> {
        const { signal, onProgress } = options;
        const from = options.from ?? defaultFrom();
        const requestGapMs = options.requestGapMs ?? REQUEST_GAP_MS;
        const maxResumes = options.maxResumes ?? MAX_RESUMES;

        const pauseBeforeRequest = async () => {
            if (requestGapMs > 0) await abortableSleep(requestGapMs, signal);
        };
        const shouldStop = () => Boolean(signal?.aborted || options.shouldStop?.());
        const stoppedWhilePaused = async () => {
            if (shouldStop()) return true;
            const stopped = await options.waitIfPaused?.();
            return Boolean(stopped) || shouldStop();
        };

        const channel = createSyncChannel(api.listener, utils.logger);
        try {
            const zproto = await loadZProto(utils);
            // Một khóa định danh cho cả lần đồng bộ (kể cả khi gửi lại): điện thoại đã đồng ý khóa này thì không hỏi lại
            const identityKey = zproto.generateKeyPair();
            let index = 0;
            let resumes = 0;

            /** Gửi một yêu cầu; kết nối đứt thì chờ nối lại rồi gửi lại đúng yêu cầu đó */
            const send = async (request: SyncRequest) => {
                for (;;) {
                    if (await stoppedWhilePaused()) throw cancelledError();
                    try {
                        return await runSyncSession(utils, channel, zproto, identityKey, {
                            ...request,
                            index: index++,
                            deviceName: options.deviceName ?? "Chrome - Windows",
                            confirmTimeout: options.confirmTimeout ?? 120_000,
                            batchTimeout: options.batchTimeout ?? 30_000,
                            signal,
                            onDeviceStatus: (status) => onProgress?.({ type: "device_status", status }),
                            onAccepted: () => onProgress?.({ type: "request_accepted" }),
                        });
                    } catch (error) {
                        const canResume =
                            error instanceof ZaloSyncError &&
                            error.code === SyncErrorCode.ConnectionClosed &&
                            options.reconnect &&
                            resumes < maxResumes &&
                            !shouldStop();
                        if (!canResume) throw error;
                        resumes += 1;
                        onProgress?.({
                            type: "resuming",
                            attempt: resumes,
                            maxResumes,
                            request: request.type,
                            reason: error.message,
                        });
                        await options.reconnect!();
                        onProgress?.({ type: "resumed", attempt: resumes, request: request.type });
                        await pauseBeforeRequest();
                    }
                }
            };

            /** Hội thoại và người gửi lặp lại qua các đợt: nhớ lại để không hỏi Zalo lần nữa (null = không giải được) */
            const knownIds = new Map<string, string | null>();
            const resolveIds = async (ids: Set<string>) => {
                const missing = [...ids].filter((id) => !knownIds.has(id));
                for (let i = 0; i < missing.length; i += GID_DECRYPT_CHUNK) {
                    const chunk = missing.slice(i, i + GID_DECRYPT_CHUNK);
                    const resolved = (await api.decryptGlobalID(chunk)) ?? {};
                    for (const id of chunk) knownIds.set(id, resolved[id] ? String(resolved[id]) : null);
                }
            };

            const buildConversations = async (
                entries: [string, ProtoConversation][],
                messagesByPartition: PartitionMessages,
            ): Promise<SyncedConversation[]> => {
                const messagesOf = (partition: string) => [...(messagesByPartition.get(partition)?.values() ?? [])];

                const ids = new Set<string>();
                for (const [partition, conversation] of entries) {
                    ids.add(conversation.convId);
                    for (const { senderId, meta } of messagesOf(partition)) {
                        ids.add(senderId);
                        if (meta?.quote) ids.add(meta.quote.ownerId);
                        for (const { uid } of meta?.mentions ?? []) if (uid !== MENTION_ALL_UID) ids.add(uid);
                    }
                }
                ids.delete("");
                await resolveIds(ids);

                // id trong meta: Zalo không giải được thì giữ nguyên
                const realId = (id: string) => knownIds.get(id) ?? id;
                const resolveMeta = (meta?: SyncMessageMeta): SyncMessageMeta | undefined =>
                    meta && {
                        ...meta,
                        mentions: meta.mentions.map((mention) => ({ ...mention, uid: realId(mention.uid) })),
                        quote: meta.quote && { ...meta.quote, ownerId: realId(meta.quote.ownerId) },
                    };

                return entries.map(([partition, conversation]) => ({
                    threadId: knownIds.get(conversation.convId) ?? null,
                    type: conversation.convType === SyncConversationType.Group ? ThreadType.Group : ThreadType.User,
                    lastTs: conversation.lastTs,
                    lastMsgId: conversation.lastGlobalId,
                    lastCliMsgId: conversation.lastClientId,
                    respondedByMe: conversation.respondedByMe,
                    partition,
                    messages: messagesOf(partition)
                        .sort((a, b) => a.timestamp - b.timestamp)
                        .map((message) => ({
                            msgId: message.globalId,
                            cliMsgId: message.clientId,
                            uidFrom: knownIds.get(message.senderId) ?? null,
                            ts: message.timestamp,
                            msgType: message.msgType,
                            status: message.msgStatus,
                            content: message.content,
                            meta: resolveMeta(message.meta),
                        })),
                }));
            };

            // ---- Danh sách hội thoại ----
            const conversationResult = await send({
                type: "conversation",
                priority: SyncTaskPriority.High,
                queries: [{ partition: "", from, to: Number.MAX_SAFE_INTEGER, limit: UNLIMITED }],
            });
            const errors = [...conversationResult.errors];
            const conversations = new Map<string, ProtoConversation>();
            for (const chunk of conversationResult.chunks) {
                for (const conversation of decodeConversationChunk(chunk).conversations)
                    conversations.set(partitionOf(conversation), conversation);
            }
            const entries = [...conversations.entries()];
            onProgress?.({ type: "conversations", total: entries.length });

            // ---- Tin nhắn, từng đợt tối đa 30 hội thoại ----
            const allMessages: PartitionMessages = new Map();
            let messageCount = 0;
            for (let i = 0; options.messages !== false && i < entries.length; i += MAX_QUERIES_PER_REQUEST) {
                if (await stoppedWhilePaused()) break;
                await pauseBeforeRequest();
                if (await stoppedWhilePaused()) break;

                const batch = entries.slice(i, i + MAX_QUERIES_PER_REQUEST);
                const messageResult = await send({
                    type: "message",
                    priority: SyncTaskPriority.Low,
                    queries: batch.map(([partition, conversation]) => ({
                        partition,
                        from,
                        to: conversation.lastTs,
                        limit: UNLIMITED,
                    })),
                });
                errors.push(...messageResult.errors);

                // Có onBatch: giao đợt này ngay rồi bỏ khỏi bộ nhớ
                const received: PartitionMessages = options.onBatch ? new Map() : allMessages;
                for (const chunk of messageResult.chunks) {
                    for (const partition of decodeMessageChunk(chunk).partitions) {
                        let messages = received.get(partition.id);
                        if (!messages) received.set(partition.id, (messages = new Map()));
                        for (const message of partition.messages) {
                            const key = message.globalId !== "0" ? message.globalId : `c${message.clientId}`;
                            if (!messages.has(key)) messageCount++;
                            messages.set(key, message);
                        }
                    }
                }
                if (options.onBatch) await options.onBatch(await buildConversations(batch, received));
                onProgress?.({
                    type: "messages",
                    conversations: Math.min(i + MAX_QUERIES_PER_REQUEST, entries.length),
                    totalConversations: entries.length,
                    messages: messageCount,
                });
            }

            const result = await buildConversations(entries, allMessages);
            return { conversations: result.sort((a, b) => b.lastTs - a.lastTs), errors, resumes };
        } finally {
            channel.close();
        }
    };
});
