'use strict';

var ZaloSyncError = require('../Errors/ZaloSyncError.cjs');
var Enum = require('../models/Enum.cjs');
var channel = require('../sync/channel.cjs');
var proto = require('../sync/proto.cjs');
var session = require('../sync/session.cjs');
var zproto = require('../sync/zproto.cjs');
var utils = require('../utils.cjs');

const UNLIMITED = 2147483647;
/** Zalo Web không bao giờ hỏi quá 30 hội thoại một lần */
const MAX_QUERIES_PER_REQUEST = 30;
const REQUEST_GAP_MS = 2500;
const MAX_RESUMES = 3;
const GID_DECRYPT_CHUNK = 50;
/** uid của mention @All */
const MENTION_ALL_UID = "-1";
const partitionOf = (conversation) => `${conversation.convType === proto.SyncConversationType.Group ? "group" : "oneone"}/${conversation.convId}`;
function defaultFrom() {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - 14);
    return date.getTime();
}
function abortableSleep(ms, signal) {
    return new Promise((resolve) => {
        if (signal === null || signal === void 0 ? void 0 : signal.aborted)
            return resolve();
        const done = () => {
            clearTimeout(timer);
            signal === null || signal === void 0 ? void 0 : signal.removeEventListener("abort", done);
            resolve();
        };
        const timer = setTimeout(done, ms);
        signal === null || signal === void 0 ? void 0 : signal.addEventListener("abort", done, { once: true });
    });
}
const syncMessagesFromPhoneFactory = utils.apiFactory()((api, ctx, utils) => {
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
    return async function syncMessagesFromPhone(options = {}) {
        var _a, _b, _c;
        const { signal, onProgress } = options;
        const from = (_a = options.from) !== null && _a !== void 0 ? _a : defaultFrom();
        const requestGapMs = (_b = options.requestGapMs) !== null && _b !== void 0 ? _b : REQUEST_GAP_MS;
        const maxResumes = (_c = options.maxResumes) !== null && _c !== void 0 ? _c : MAX_RESUMES;
        const pauseBeforeRequest = async () => {
            if (requestGapMs > 0)
                await abortableSleep(requestGapMs, signal);
        };
        const shouldStop = () => { var _a; return Boolean((signal === null || signal === void 0 ? void 0 : signal.aborted) || ((_a = options.shouldStop) === null || _a === void 0 ? void 0 : _a.call(options))); };
        const stoppedWhilePaused = async () => {
            var _a;
            if (shouldStop())
                return true;
            const stopped = await ((_a = options.waitIfPaused) === null || _a === void 0 ? void 0 : _a.call(options));
            return Boolean(stopped) || shouldStop();
        };
        const channel$1 = channel.createSyncChannel(api.listener, utils.logger);
        try {
            const zproto$1 = await zproto.loadZProto(utils);
            // Một khóa định danh cho cả lần đồng bộ (kể cả khi gửi lại): điện thoại đã đồng ý khóa này thì không hỏi lại
            const identityKey = zproto$1.generateKeyPair();
            let index = 0;
            let resumes = 0;
            /** Gửi một yêu cầu; kết nối đứt thì chờ nối lại rồi gửi lại đúng yêu cầu đó */
            const send = async (request) => {
                var _a, _b, _c;
                for (;;) {
                    if (await stoppedWhilePaused())
                        throw session.cancelledError();
                    try {
                        return await session.runSyncSession(utils, channel$1, zproto$1, identityKey, Object.assign(Object.assign({}, request), { index: index++, deviceName: (_a = options.deviceName) !== null && _a !== void 0 ? _a : "Chrome - Windows", confirmTimeout: (_b = options.confirmTimeout) !== null && _b !== void 0 ? _b : 120000, batchTimeout: (_c = options.batchTimeout) !== null && _c !== void 0 ? _c : 30000, signal, onDeviceStatus: (status) => onProgress === null || onProgress === void 0 ? void 0 : onProgress({ type: "device_status", status }), onAccepted: () => onProgress === null || onProgress === void 0 ? void 0 : onProgress({ type: "request_accepted" }) }));
                    }
                    catch (error) {
                        const canResume = error instanceof ZaloSyncError.ZaloSyncError &&
                            error.code === ZaloSyncError.SyncErrorCode.ConnectionClosed &&
                            options.reconnect &&
                            resumes < maxResumes &&
                            !shouldStop();
                        if (!canResume)
                            throw error;
                        resumes += 1;
                        onProgress === null || onProgress === void 0 ? void 0 : onProgress({
                            type: "resuming",
                            attempt: resumes,
                            maxResumes,
                            request: request.type,
                            reason: error.message,
                        });
                        await options.reconnect();
                        onProgress === null || onProgress === void 0 ? void 0 : onProgress({ type: "resumed", attempt: resumes, request: request.type });
                        await pauseBeforeRequest();
                    }
                }
            };
            /** Hội thoại và người gửi lặp lại qua các đợt: nhớ lại để không hỏi Zalo lần nữa (null = không giải được) */
            const knownIds = new Map();
            const resolveIds = async (ids) => {
                var _a;
                const missing = [...ids].filter((id) => !knownIds.has(id));
                for (let i = 0; i < missing.length; i += GID_DECRYPT_CHUNK) {
                    const chunk = missing.slice(i, i + GID_DECRYPT_CHUNK);
                    const resolved = (_a = (await api.decryptGlobalID(chunk))) !== null && _a !== void 0 ? _a : {};
                    for (const id of chunk)
                        knownIds.set(id, resolved[id] ? String(resolved[id]) : null);
                }
            };
            const buildConversations = async (entries, messagesByPartition) => {
                var _a;
                const messagesOf = (partition) => { var _a, _b; return [...((_b = (_a = messagesByPartition.get(partition)) === null || _a === void 0 ? void 0 : _a.values()) !== null && _b !== void 0 ? _b : [])]; };
                const ids = new Set();
                for (const [partition, conversation] of entries) {
                    ids.add(conversation.convId);
                    for (const { senderId, meta } of messagesOf(partition)) {
                        ids.add(senderId);
                        if (meta === null || meta === void 0 ? void 0 : meta.quote)
                            ids.add(meta.quote.ownerId);
                        for (const { uid } of (_a = meta === null || meta === void 0 ? void 0 : meta.mentions) !== null && _a !== void 0 ? _a : [])
                            if (uid !== MENTION_ALL_UID)
                                ids.add(uid);
                    }
                }
                ids.delete("");
                await resolveIds(ids);
                // id trong meta: Zalo không giải được thì giữ nguyên
                const realId = (id) => { var _a; return (_a = knownIds.get(id)) !== null && _a !== void 0 ? _a : id; };
                const resolveMeta = (meta) => meta && Object.assign(Object.assign({}, meta), { mentions: meta.mentions.map((mention) => (Object.assign(Object.assign({}, mention), { uid: realId(mention.uid) }))), quote: meta.quote && Object.assign(Object.assign({}, meta.quote), { ownerId: realId(meta.quote.ownerId) }) });
                return entries.map(([partition, conversation]) => {
                    var _a;
                    return ({
                        threadId: (_a = knownIds.get(conversation.convId)) !== null && _a !== void 0 ? _a : null,
                        type: conversation.convType === proto.SyncConversationType.Group ? Enum.ThreadType.Group : Enum.ThreadType.User,
                        lastTs: conversation.lastTs,
                        lastMsgId: conversation.lastGlobalId,
                        lastCliMsgId: conversation.lastClientId,
                        respondedByMe: conversation.respondedByMe,
                        partition,
                        messages: messagesOf(partition)
                            .sort((a, b) => a.timestamp - b.timestamp)
                            .map((message) => {
                            var _a;
                            return ({
                                msgId: message.globalId,
                                cliMsgId: message.clientId,
                                uidFrom: (_a = knownIds.get(message.senderId)) !== null && _a !== void 0 ? _a : null,
                                ts: message.timestamp,
                                msgType: message.msgType,
                                status: message.msgStatus,
                                content: message.content,
                                meta: resolveMeta(message.meta),
                            });
                        }),
                    });
                });
            };
            // ---- Danh sách hội thoại ----
            const conversationResult = await send({
                type: "conversation",
                priority: session.SyncTaskPriority.High,
                queries: [{ partition: "", from, to: Number.MAX_SAFE_INTEGER, limit: UNLIMITED }],
            });
            const errors = [...conversationResult.errors];
            const conversations = new Map();
            for (const chunk of conversationResult.chunks) {
                for (const conversation of proto.decodeConversationChunk(chunk).conversations)
                    conversations.set(partitionOf(conversation), conversation);
            }
            const entries = [...conversations.entries()];
            onProgress === null || onProgress === void 0 ? void 0 : onProgress({ type: "conversations", total: entries.length });
            // ---- Tin nhắn, từng đợt tối đa 30 hội thoại ----
            const allMessages = new Map();
            let messageCount = 0;
            for (let i = 0; options.messages !== false && i < entries.length; i += MAX_QUERIES_PER_REQUEST) {
                if (await stoppedWhilePaused())
                    break;
                await pauseBeforeRequest();
                if (await stoppedWhilePaused())
                    break;
                const batch = entries.slice(i, i + MAX_QUERIES_PER_REQUEST);
                const messageResult = await send({
                    type: "message",
                    priority: session.SyncTaskPriority.Low,
                    queries: batch.map(([partition, conversation]) => ({
                        partition,
                        from,
                        to: conversation.lastTs,
                        limit: UNLIMITED,
                    })),
                });
                errors.push(...messageResult.errors);
                // Có onBatch: giao đợt này ngay rồi bỏ khỏi bộ nhớ
                const received = options.onBatch ? new Map() : allMessages;
                for (const chunk of messageResult.chunks) {
                    for (const partition of proto.decodeMessageChunk(chunk).partitions) {
                        let messages = received.get(partition.id);
                        if (!messages)
                            received.set(partition.id, (messages = new Map()));
                        for (const message of partition.messages) {
                            const key = message.globalId !== "0" ? message.globalId : `c${message.clientId}`;
                            if (!messages.has(key))
                                messageCount++;
                            messages.set(key, message);
                        }
                    }
                }
                if (options.onBatch)
                    await options.onBatch(await buildConversations(batch, received));
                onProgress === null || onProgress === void 0 ? void 0 : onProgress({
                    type: "messages",
                    conversations: Math.min(i + MAX_QUERIES_PER_REQUEST, entries.length),
                    totalConversations: entries.length,
                    messages: messageCount,
                });
            }
            const result = await buildConversations(entries, allMessages);
            return { conversations: result.sort((a, b) => b.lastTs - a.lastTs), errors, resumes };
        }
        finally {
            channel$1.close();
        }
    };
});

exports.syncMessagesFromPhoneFactory = syncMessagesFromPhoneFactory;
