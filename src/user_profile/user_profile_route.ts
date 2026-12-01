// The user profile's hash URL, "#user/{user_id}", as zulip/zulip's
// web/src/hashchange.ts (Apache-2.0) reads it. The profile opens
// over the current view, as an overlay.

// Undefined for a hash that is not the profile's. A section that is
// not a user id is NaN, which names no user.
export function parse_user_profile_hash(hash: string): {user_id: number} | undefined {
    const [base, section = ""] = hash.replace(/^#/, "").split("/", 2);
    if (base !== "user") {
        return undefined;
    }
    return {user_id: /^\d+$/.test(section) ? Number.parseInt(section, 10) : Number.NaN};
}

export function user_profile_hash(user_id: number): string {
    return `#user/${user_id}`;
}
