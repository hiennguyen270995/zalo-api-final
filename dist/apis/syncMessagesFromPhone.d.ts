import { ThreadType } from "../models/Enum.js";
import { type SyncMessageMeta, type SyncMessageStatus } from "../sync/proto.js";
import { type SyncDeviceStatus, type SyncPartitionError, type SyncRequest } from "../sync/session.js";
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
{
    type: "request_accepted";
} | {
    type: "device_status";
    status: SyncDeviceStatus;
} | {
    type: "conversations";
    total: number;
} | {
    type: "messages";
    conversations: number;
    totalConversations: number;
    messages: number;
} | {
    type: "resuming";
    attempt: number;
    maxResumes: number;
    request: SyncRequest["type"];
    reason: string;
} | {
    type: "resumed";
    attempt: number;
    request: SyncRequest["type"];
};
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
export declare const syncMessagesFromPhoneFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (options?: SyncMessagesFromPhoneOptions) => Promise<SyncMessagesFromPhoneResponse>;
