/**
 * Chạy thử các API mới với Zalo thật, đăng nhập bằng test/credentials.json (đã được git bỏ qua).
 *   npm run test:smoke              # chỉ đọc
 *   npm run test:smoke -- --poll    # thêm bình chọn: TẠO bình chọn thật trong nhóm test.groupId
 *
 * Chỉ gọi HTTP, không mở websocket nên không ngắt listener đang chạy của tài khoản.
 * Không in cookie, số điện thoại, tên hay nội dung tin nhắn.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { Zalo } from "../dist/index.js";

const FILE = new URL("./credentials.json", import.meta.url);
const GAP_MS = 500;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Chạy lần lượt các kiểm tra; trả { passed, failed, skipped } */
export async function runChecks(
    api,
    { phones = [], groupId = "", poll = false, gapMs = GAP_MS, log = console.log } = {},
) {
    const total = { passed: 0, failed: 0, skipped: 0 };
    async function check(name, run) {
        await sleep(gapMs);
        try {
            const note = await run();
            total.passed += 1;
            log(`ĐẠT    ${name}: ${note}`);
        } catch (error) {
            total.failed += 1;
            log(`LỖI    ${name}: [${error.code ?? "-"}] ${error.message}`);
        }
    }
    function skip(name, reason) {
        total.skipped += 1;
        log(`BỎ QUA ${name}: ${reason}`);
    }

    // ---- Nhãn dán ----
    let cateId = null;
    await check("searchSticker", async () => {
        const found = await api.searchSticker("xin chào", 10);
        assert.ok(Array.isArray(found) && found.length > 0, "không tìm thấy nhãn dán");
        assert.ok(found[0].sticker_id, "thiếu sticker_id");
        cateId = Number(found[0].cate_id) || null;
        return `${found.length} nhãn dán`;
    });
    await check("getStickerSuggestedKeywords", async () => {
        const { keywords } = await api.getStickerSuggestedKeywords();
        assert.ok(Array.isArray(keywords), "keywords không phải mảng");
        return `${keywords.length} từ khóa`;
    });
    await check("getStickerCategories", async () => {
        const { data } = await api.getStickerCategories();
        assert.ok(Array.isArray(data), "data không phải mảng");
        const first = data[0];
        cateId = Number(first && typeof first === "object" ? (first.cateId ?? first.id) : first) || cateId;
        return `${data.length} bộ`;
    });
    if (cateId) {
        await check("getStickerCategoryInfo", async () => {
            const info = await api.getStickerCategoryInfo(cateId);
            assert.equal(Number(info?.id), cateId);
            assert.ok(info.name, "thiếu tên bộ");
            return "đúng bộ đã hỏi";
        });
        await check("getStickerCategoryDetail", async () => {
            const stickers = await api.getStickerCategoryDetail(cateId);
            assert.ok(Array.isArray(stickers) && stickers.length > 0, "bộ rỗng");
            assert.ok(stickers[0].id, "thiếu id");
            return `${stickers.length} nhãn dán`;
        });
    } else {
        skip("getStickerCategoryInfo", "không có id bộ nhãn dán để thử");
        skip("getStickerCategoryDetail", "không có id bộ nhãn dán để thử");
    }

    // ---- GIF ----
    const checkGifs = ({ data_list }) => {
        assert.ok(Array.isArray(data_list) && data_list.length > 0, "không có GIF");
        assert.ok(data_list[0].id && data_list[0].original?.url, "thiếu id / original.url");
        return `${data_list.length} GIF`;
    };
    await check("searchGiphyGif", async () => checkGifs(await api.searchGiphyGif("cat")));
    await check("getGiphyGifTrending", async () => checkGifs(await api.getGiphyGifTrending()));

    // ---- Người dùng, nhóm ----
    if (phones.length) {
        await check("getMultiUsersByPhones", async () => {
            const users = Object.values(await api.getMultiUsersByPhones(phones.slice(0, 3)));
            assert.ok(
                users.some((user) => user?.uid),
                "không số nào có Zalo",
            );
            return `tìm thấy ${users.filter((user) => user?.uid).length}/${Math.min(phones.length, 3)} số`;
        });
    } else skip("getMultiUsersByPhones", "chưa điền test.phones");

    await check("decryptGlobalID", async () => {
        const ids = await api.decryptGlobalID(["abc", "def"]);
        assert.deepEqual(Object.keys(ids).sort(), ["abc", "def"], "Zalo đổi dạng dữ liệu trả về");
        assert.ok(
            Object.values(ids).every((id) => typeof id === "string"),
            "id không phải chuỗi",
        );
        return "đúng dạng { id mã hóa: id thật }";
    });

    await check("getRelatedFriendGroup", async () => {
        const friends = await api.getAllFriends();
        const ids = friends.slice(0, 5).map((friend) => String(friend.userId));
        assert.ok(ids.length, "tài khoản không có bạn bè để thử");
        const { groupRelateds } = await api.getRelatedFriendGroup(ids);
        assert.ok(groupRelateds && typeof groupRelateds === "object", "thiếu groupRelateds");
        return `${ids.length} bạn bè, ${Object.values(groupRelateds).flat().length} nhóm chung`;
    });

    await check("getCloudMessage", async () => {
        const groups = groupId ? [groupId] : Object.keys((await api.getAllGroups()).gridVerMap ?? {}).slice(0, 5);
        assert.ok(groups.length, "tài khoản không có nhóm để thử");
        for (const id of groups) {
            const seen = new Set();
            let pages = 0;
            let duplicated = 0;
            let cursor = null;
            let isOld = 0;
            while (pages < 3) {
                if (pages) await sleep(gapMs);
                let page;
                try {
                    page = await api.getCloudMessage(id, cursor, { isOld });
                } catch (error) {
                    if (error.code === -69) break;
                    throw error;
                }
                pages += 1;
                for (const { msgId } of page.groupMsgs) {
                    if (seen.has(msgId)) duplicated += 1;
                    seen.add(msgId);
                }
                if (!Number(page.hasMore) || !page.lastMsgId || page.lastMsgId === cursor) break;
                cursor = page.lastMsgId;
                isOld = page.isOld;
            }
            if (seen.size) return `${seen.size} tin khác nhau qua ${pages} trang, ${duplicated} tin lặp`;
        }
        throw new Error(`Zalo không trả tin nào ở ${groups.length} nhóm đã thử`);
    });

    // ---- Bình chọn (có ghi) ----
    if (!poll || !groupId) {
        const reason = poll ? "chưa điền test.groupId" : "cần chạy với --poll";
        for (const name of ["votePoll", "addPollOptions", "sharePoll"]) skip(name, reason);
        return total;
    }
    let created = null;
    await check("createPoll (chuẩn bị)", async () => {
        created = await api.createPoll(
            { question: "Test SDK", options: ["A", "B"], allowMultiChoices: true, allowAddNewOption: true },
            groupId,
        );
        assert.ok(created?.poll_id, "thiếu poll_id");
        return "đã tạo";
    });
    if (!created?.poll_id) return total;
    const pollId = created.poll_id;
    const options = async () => (await api.getPollDetail(String(pollId))).options;
    const optionA = created.options.find((option) => option.content === "A")?.option_id;
    await check("votePoll", async () => {
        await api.votePoll(pollId, [optionA]);
        assert.equal((await options()).find((option) => option.content === "A").voted, true, "chưa ghi phiếu");
        await api.votePoll(pollId, []);
        assert.equal(
            (await options()).some((option) => option.voted),
            false,
            "chưa rút phiếu",
        );
        return "bỏ phiếu và rút phiếu";
    });
    await check("addPollOptions", async () => {
        await api.addPollOptions({ pollId, options: [{ content: "C", voted: false }] });
        assert.ok(
            (await options()).some((option) => option.content === "C"),
            "không thấy lựa chọn mới",
        );
        return "đã thêm C";
    });
    await check("sharePoll", async () => {
        await api.sharePoll(pollId);
        return "Zalo chấp nhận";
    });
    await check("lockPoll (dọn dẹp)", async () => {
        await api.lockPoll(Number(pollId));
        return "đã khóa";
    });
    return total;
}

/**
 * Nhận các dạng cookie hay gặp: mảng, { cookies: [...] }, { tên: giá trị }, { khóa: cookie },
 * chuỗi JSON, chuỗi header "a=b; c=d".
 * Dạng lạ thì báo kiểu dữ liệu, không in giá trị.
 */
export function toCookieArray(input) {
    if (!input) return [];
    if (Array.isArray(input)) return input;
    if (typeof input === "string") return parseCookieString(input);
    if (typeof input !== "object") throw new Error(`cookie phải là JSON hoặc chuỗi, đang là ${typeof input}`);
    if (input.cookies) return toCookieArray(input.cookies);
    const entries = Object.entries(input);
    if (entries.every(([, value]) => typeof value === "string"))
        return entries.map(([name, value]) => ({ name, value, domain: "zalo.me", path: "/", secure: true }));
    if (entries.every(([, value]) => value && typeof value === "object" && (value.name || value.key)))
        return entries.map(([, value]) => value);
    const types = [...new Set(entries.map(([, value]) => (Array.isArray(value) ? "array" : typeof value)))];
    throw new Error(`không nhận ra dạng cookie: object ${entries.length} khóa, kiểu giá trị: ${types.join(", ")}`);
}

function parseCookieString(input) {
    const text = input.trim().replace(/^cookie:\s*/i, "");
    if (/^[[{]/.test(text)) return toCookieArray(JSON.parse(text));
    const pairs = text
        .split(";")
        .map((part) => part.trim())
        .filter((part) => part.indexOf("=") > 0);
    return toCookieArray(
        Object.fromEntries(pairs.map((pair) => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)])),
    );
}

/** Đăng nhập bằng test/credentials.json. Lỗi chỉ nêu tên trường và kiểu dữ liệu, không in giá trị */
export async function login() {
    const { test: config = {}, ...credentials } = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const cookies = toCookieArray(credentials.cookie ?? credentials.cookies);
    credentials.cookie = cookies;
    const missing = ["imei", "userAgent"].filter((key) => !credentials[key]);
    if (!cookies.length) missing.push("cookie");
    if (missing.length) throw new Error(`test/credentials.json còn thiếu: ${missing.join(", ")}`);
    // Thiếu cookie phiên thì Zalo luôn từ chối (mã 102): báo trước khi gọi
    const noSession = ["zpsid", "zpw_sek"].filter(
        (name) => !cookies.some((c) => (c.name ?? c.key) === name && c.value),
    );
    if (noSession.length) throw new Error(`cookie thiếu ${noSession.join(", ")}: hãy xuất lại toàn bộ cookie`);
    const api = await new Zalo({ logging: false, checkUpdate: false }).login(credentials);
    console.log("Đăng nhập thành công\n");
    return { api, config };
}

export function reportFailure(error) {
    // Lỗi JSON.parse có thể trích nội dung file (cookie): không in nguyên văn
    const message = error instanceof SyntaxError ? "test/credentials.json không phải JSON hợp lệ" : error.message;
    console.error(`Không chạy được: ${message}`);
    process.exitCode = 1;
}

async function main() {
    const { api, config } = await login();
    const total = await runChecks(api, { ...config, poll: process.argv.includes("--poll") });
    console.log(`\nĐạt ${total.passed}, lỗi ${total.failed}, bỏ qua ${total.skipped}`);
    if (total.failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch(reportFailure);
}
