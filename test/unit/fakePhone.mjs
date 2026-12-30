/**
 * Máy chủ websocket chạy tại máy, đóng vai Zalo và điện thoại: nhận lệnh 590 / 591 / 592, trả dữ liệu đồng bộ theo từng đợt.
 * Sự kiện được nén và mã hóa AES-GCM như Zalo. crypto: cách điện thoại mã hóa dữ liệu (mặc định khớp fakeWasm: không mã hóa).
 */
import crypto from "node:crypto";
import { once } from "node:events";
import zlib from "node:zlib";
import { WebSocketServer } from "ws";
import { frame } from "./fakeListener.mjs";
import { encodeConversations, encodeMessages, zstdStore } from "./syncData.mjs";
import { wasmPages } from "./fakeWasm.mjs";

const plainCrypto = () => ({ metadata: (data) => data, message: (data) => data });

function chunkFile(...chunks) {
    return Buffer.concat(
        chunks.flatMap((chunk) => {
            const size = Buffer.alloc(4);
            size.writeUInt32LE(chunk.length);
            return [size, chunk];
        }),
    );
}

export async function startPhone({
    conversations,
    messages = {},
    crypto: phoneCrypto = plainCrypto,
    onRequest,
    pages,
} = {}) {
    const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    await once(server, "listening");
    const cipherKey = crypto.randomBytes(32);
    const files = new Map();
    const requests = [];
    const commands = [];
    const phone = { requests, commands, socket: null, connections: 0 };

    const encrypted = (value) => {
        const [iv, aad] = [crypto.randomBytes(16), crypto.randomBytes(16)];
        const cipher = crypto.createCipheriv("aes-256-gcm", cipherKey, iv).setAAD(aad);
        const plain = zlib.gzipSync(JSON.stringify(value));
        const data = Buffer.concat([iv, aad, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
        return { encrypt: 2, data: encodeURIComponent(data.toString("base64")) };
    };
    phone.sendMessage = (msg) => phone.socket.send(frame(501, encrypted({ data: { msgs: [msg] } })));
    const control = (act, data) => {
        const content = { act_type: "transfer_sync2", act, data: JSON.stringify(data) };
        phone.socket.send(frame(601, encrypted({ data: { controls: [{ content }] } })));
    };

    function answer(request) {
        const { syncId, req } = request;
        const send = (act, data) => control(act, { syncId, ...data });
        send("transfer_status", { status: requests.length === 1 ? 3 : 5 });
        send("transfer_status", { status: 4 });
        const cipher = phoneCrypto(request);
        const upload = (data) => {
            const url = `https://files.test/${files.size}`;
            files.set(url, data);
            return url;
        };
        if (req.type === "conversation") {
            const body = zstdStore(encodeConversations(conversations));
            const msgUrl = upload(chunkFile(cipher.metadata(body)));
            return send("upload_batch", { idx: 0, isLast: true, err: 0, batchType: 2, msgUrl });
        }
        const partitions = req.queries.map(({ partition }) => ({ id: partition, messages: messages[partition] ?? [] }));
        const half = Math.ceil(partitions.length / 2);
        const metadata = cipher.metadata(zstdStore(encodeMessages(partitions.slice(0, half))));
        const rest = cipher.message(zstdStore(encodeMessages(partitions.slice(half))));
        // đợt cuối tới trước đợt chứa khóa
        send("upload_batch", { idx: 1, isLast: true, err: 0, batchType: 1, msgUrl: upload(chunkFile(rest)) });
        send("upload_batch", { idx: 0, err: 0, batchType: 2, msgUrl: upload(chunkFile(metadata)) });
    }

    server.on("connection", (socket, { headers }) => {
        phone.socket = socket;
        phone.headers = headers;
        phone.connections += 1;
        socket.on("message", (raw) => {
            const cmd = raw.readUInt16LE(1);
            const { data, reqId } = JSON.parse(raw.subarray(4).toString());
            if (![590, 591, 592].includes(cmd)) return;
            commands.push({ cmd, reqId, data });
            if (cmd === 590) requests.push(data);
            const custom = cmd === 590 ? onRequest?.(requests.length - 1, { phone, control, data }) : undefined;
            if (custom === "drop") return socket.terminate();
            socket.send(frame(cmd, encrypted({ error_code: 0, error_message: "", data: { reqId, ...custom?.ack } })));
            if (cmd === 590 && !custom) answer(data);
        });
        socket.send(frame(1, { key: cipherKey.toString("base64") }, 1));
    });

    const responses = pages ?? wasmPages();
    return Object.assign(phone, {
        url: `ws://127.0.0.1:${server.address().port}`,
        fetch: (url) => {
            if (url in responses) return new Response(responses[url]);
            if (files.has(url)) return new Response(files.get(url));
        },
        close: async () => {
            for (const client of server.clients) client.terminate();
            server.close();
            await once(server, "close");
        },
    });
}
