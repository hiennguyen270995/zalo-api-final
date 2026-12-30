import { ZaloApiError } from "../Errors/ZaloApiError.js";
import { apiFactory } from "../utils.js";

export type GetRelatedFriendGroupResponse = {
    /**
     * Friend ID -> IDs of the groups shared with that friend
     */
    groupRelateds: Record<string, string[]>;
};

export const getRelatedFriendGroupFactory = apiFactory<GetRelatedFriendGroupResponse>()((api, ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.friend[0]}/api/friend/group/related`);

    /**
     * Get groups that you share with friend(s)
     *
     * @param friendId Friend ID(s)
     *
     * @throws ZaloApiError
     */
    return async function getRelatedFriendGroup(friendId: string | string[]) {
        const friendIds = Array.isArray(friendId) ? friendId : [friendId];
        if (friendIds.length == 0 || friendIds.some((id) => typeof id != "string" || !id))
            throw new ZaloApiError("Missing friendId");

        const params = {
            friend_ids: JSON.stringify(friendIds),
            imei: ctx.imei,
        };

        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

        const response = await utils.request(serviceURL, {
            method: "POST",
            body: new URLSearchParams({
                params: encryptedParams,
            }),
        });

        return utils.resolve(response);
    };
});
