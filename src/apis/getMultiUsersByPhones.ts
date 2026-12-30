import { ZaloApiError } from "../Errors/ZaloApiError.js";
import type { FindUserResponse } from "./findUser.js";
import { apiFactory } from "../utils.js";

/**
 * Keys are phone numbers in international format (84xxxxxxxxx)
 */
export type GetMultiUsersByPhonesResponse = Record<string, FindUserResponse>;

export const getMultiUsersByPhonesFactory = apiFactory<GetMultiUsersByPhonesResponse>()((api, ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.friend[0]}/api/friend/profile/multiget`);

    /**
     * Find many users by phone numbers in one request
     *
     * @param phoneNumbers Phone number(s), every character that is not a digit is ignored
     * @param avatarSize Avatar size (default: 240)
     *
     * @throws ZaloApiError
     */
    return async function getMultiUsersByPhones(phoneNumbers: string | string[], avatarSize: number = 240) {
        const phones = (Array.isArray(phoneNumbers) ? phoneNumbers : [phoneNumbers])
            .map((phone) => String(phone ?? "").replace(/\D/g, ""))
            .filter((phone) => phone.length > 0)
            .map((phone) => (phone.startsWith("0") && ctx.language == "vi" ? "84" + phone.slice(1) : phone));
        if (phones.length == 0) throw new ZaloApiError("Missing phoneNumbers");

        const params = {
            phones: phones,
            avatar_size: avatarSize,
            language: ctx.language,
        };

        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

        const response = await utils.request(utils.makeURL(serviceURL, { params: encryptedParams }), {
            method: "GET",
        });

        return utils.resolve(response);
    };
});
