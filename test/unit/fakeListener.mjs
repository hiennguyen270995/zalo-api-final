import { EventEmitter } from "node:events";

/** Khung websocket của Zalo: [phiên bản][lệnh 2 byte][lệnh con] + JSON */
export function frame(cmd, body, subCmd = 0) {
    const header = Buffer.alloc(4);
    header[0] = 1;
    header.writeUInt16LE(cmd, 1);
    header[3] = subCmd;
    return Buffer.concat([header, Buffer.from(JSON.stringify(body))]);
}

/** Sự kiện điều khiển (lệnh 601), không mã hóa */
export const controlFrame = (...contents) =>
    frame(601, { encrypt: 0, data: JSON.stringify({ data: { controls: contents.map((content) => ({ content })) } }) });

export const syncControl = (act, data) => ({ act_type: "transfer_sync2", act, data: JSON.stringify(data) });

export const openSocket = () => Object.assign(new EventEmitter(), { readyState: 1 });

export function fakeListener() {
    const listener = Object.assign(new EventEmitter(), { ws: openSocket(), cipherKey: "k", id: 5, sent: [] });
    listener.sendWs = (payload, requireId) => listener.sent.push({ payload, requireId });
    return listener;
}
