import type { FactoryUtils } from "../utils.js";

/** Phần của FactoryUtils mà luồng đồng bộ dùng: cùng cookie, user agent, proxy với phiên đang chạy */
export type SyncHttp = Pick<FactoryUtils<unknown>, "request" | "logger">;
