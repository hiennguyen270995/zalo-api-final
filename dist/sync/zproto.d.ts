import type { SyncHttp } from "./types.js";
export type KeyPair = {
    publicKey: Uint8Array;
    privateKey: Uint8Array;
};
export type ZProto = {
    generateKeyPair(): KeyPair;
    decryptMetadata(ciphertext: Uint8Array, identityKey: KeyPair, ephemeralPrivateKey: Uint8Array): {
        sessionId: Uint8Array;
        plaintext: Uint8Array;
        senderIdentity: Uint8Array;
        sessionRecord: Uint8Array;
    };
    decryptMessage(ciphertext: Uint8Array, sessionRecord: Uint8Array): {
        sessionId: Uint8Array;
        plaintext: Uint8Array;
    };
};
/** Tải (một lần mỗi tiến trình) và khởi tạo module libzproto của Zalo */
export declare function loadZProto(http: SyncHttp): Promise<ZProto>;
