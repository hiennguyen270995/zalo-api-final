import { ZaloApiError } from "../Errors/ZaloApiError.js";
import { apiFactory } from "../utils.js";

/**
 * Encrypted ID -> real user ID / group ID. IDs that Zalo cannot resolve are missing.
 */
export type DecryptGlobalIDResponse = Record<string, string>;

export const decryptGlobalIDFactory = apiFactory<DecryptGlobalIDResponse>()((api, ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.profile[0]}/api/gid/decrypt`);

    /**
     * Resolve the encrypted IDs used by the phone sync protocol to real user / group IDs
     *
     * @param ids Encrypted ID(s)
     *
     * @throws ZaloApiError
     */
    return async function decryptGlobalID(ids: string | string[]) {
        const globalUids = Array.isArray(ids) ? ids : [ids];
        if (globalUids.length == 0 || globalUids.some((id) => typeof id != "string" || !id))
            throw new ZaloApiError("Missing global id");

        const encryptedParams = utils.encodeAES(JSON.stringify({ globalUids: JSON.stringify(globalUids) }));
        if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

        const response = await utils.request(utils.makeURL(serviceURL, { params: encryptedParams }), {
            method: "GET",
        });

        // Zalo wraps the map one level deeper than other APIs: { data: { [encrypted ID]: real ID } }
        return utils.resolve(response, ({ data }) => (data as { data?: DecryptGlobalIDResponse } | null)?.data ?? {});
    };
});
