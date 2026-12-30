'use strict';

var ZaloApiError = require('../Errors/ZaloApiError.cjs');
var utils = require('../utils.cjs');

const getRelatedFriendGroupFactory = utils.apiFactory()((api, ctx, utils) => {
    const serviceURL = utils.makeURL(`${api.zpwServiceMap.friend[0]}/api/friend/group/related`);
    /**
     * Get groups that you share with friend(s)
     *
     * @param friendId Friend ID(s)
     *
     * @throws ZaloApiError
     */
    return async function getRelatedFriendGroup(friendId) {
        const friendIds = Array.isArray(friendId) ? friendId : [friendId];
        if (friendIds.length == 0 || friendIds.some((id) => typeof id != "string" || !id))
            throw new ZaloApiError.ZaloApiError("Missing friendId");
        const params = {
            friend_ids: JSON.stringify(friendIds),
            imei: ctx.imei,
        };
        const encryptedParams = utils.encodeAES(JSON.stringify(params));
        if (!encryptedParams)
            throw new ZaloApiError.ZaloApiError("Failed to encrypt params");
        const response = await utils.request(serviceURL, {
            method: "POST",
            body: new URLSearchParams({
                params: encryptedParams,
            }),
        });
        return utils.resolve(response);
    };
});

exports.getRelatedFriendGroupFactory = getRelatedFriendGroupFactory;
