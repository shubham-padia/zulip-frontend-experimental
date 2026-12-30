// The names of new custom emoji: which one a file suggests, and
// whether the server will take it, as upload_emoji in zulip/zulip's
// zerver/views/realm_emoji.py (Apache-2.0).

import type {RealmEmoji} from "../../state/types.ts";
import {remove_diacritics} from "../../util.ts";

// Spaces become underscores, as the server stores names.
export function stored_emoji_name(name: string): string {
    return name.trim().replaceAll(" ", "_");
}

// "Slow Snail (2).png" suggests "slow_snail_2". Empty for a file whose
// name has nothing that the server takes.
export function emoji_name_of_file(file_name: string): string {
    return remove_diacritics(file_name.replace(/\.[^.]*$/, ""))
        .toLowerCase()
        .replaceAll(/[^0-9a-z_-]+/g, "_")
        .replaceAll(/^[_-]+|[_-]+$/g, "");
}

export type EmojiNameStatus =
    | {kind: "free"}
    // Zulip has a default emoji with the name, which only
    // administrators may override.
    | {kind: "overrides_default"}
    | {kind: "default_emoji"}
    | {kind: "missing"}
    | {kind: "invalid_characters"}
    | {kind: "invalid_end"}
    | {kind: "taken"; by: RealmEmoji}
    // By an emoji before it in the same list.
    | {kind: "repeated"};

export function is_usable(status: EmojiNameStatus): boolean {
    return status.kind === "free" || status.kind === "overrides_default";
}

// The status of each of several names, as the user typed them.
export function emoji_name_statuses(
    names: readonly string[],
    options: {
        custom_emoji: readonly RealmEmoji[];
        is_default_emoji: (name: string) => boolean;
        can_override: boolean;
    },
): EmojiNameStatus[] {
    const taken = new Map(
        options.custom_emoji
            .filter((emoji) => !emoji.deactivated)
            .map((emoji) => [emoji.name, emoji]),
    );
    const seen = new Set<string>();
    return names.map((typed_name): EmojiNameStatus => {
        const name = stored_emoji_name(typed_name);
        if (name === "") {
            return {kind: "missing"};
        }
        if (!/^[0-9a-z_-]+$/.test(name)) {
            return {kind: "invalid_characters"};
        }
        if (/[_-]$/.test(name)) {
            return {kind: "invalid_end"};
        }
        const by = taken.get(name);
        if (by !== undefined) {
            return {kind: "taken", by};
        }
        if (seen.has(name)) {
            return {kind: "repeated"};
        }
        if (!options.is_default_emoji(name)) {
            seen.add(name);
            return {kind: "free"};
        }
        if (!options.can_override) {
            return {kind: "default_emoji"};
        }
        seen.add(name);
        return {kind: "overrides_default"};
    });
}
