export type GetRelatedFriendGroupResponse = {
    /**
     * Friend ID -> IDs of the groups shared with that friend
     */
    groupRelateds: Record<string, string[]>;
};
export declare const getRelatedFriendGroupFactory: (ctx: import("../context.js").ContextBase, api: import("../zalo.js").API) => (friendId: string | string[]) => Promise<GetRelatedFriendGroupResponse>;
