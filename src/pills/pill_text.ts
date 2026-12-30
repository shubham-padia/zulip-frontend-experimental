// Making pills of typed or pasted text, as the create_item_from_text
// functions of zulip/zulip's web/src/user_pill.ts, user_group_pill.ts
// and stream_pill.ts, and input_pill.ts's insertManyPills
// (Apache-2.0).

import type {ChannelInfo} from "../state/types.ts";
import type {MemberItem} from "../typeahead/member_ranking.ts";
import {group_matching_names} from "../typeahead/people_ranking.ts";
import {is_numeric_string} from "../util.ts";

export type NamedItem = MemberItem | {type: "channel"; channel: ChannelInfo};

// The user's and the group's id can be the same.
export function item_key(item: NamedItem): string {
    if (item.type === "user") {
        return `user:${item.user.user_id}`;
    }
    return item.type === "user_group"
        ? `group:${item.group.id}`
        : `channel:${item.channel.stream_id}`;
}

function item_names(item: NamedItem): (string | null)[] {
    if (item.type === "user") {
        return [item.user.full_name, item.user.email, item.user.delivery_email];
    }
    if (item.type === "user_group") {
        return [item.group.name, ...group_matching_names(item.group)].flatMap((name) => [
            name,
            `@${name}`,
        ]);
    }
    return [`#${item.channel.name}`, item.channel.name];
}

// The items that a text names in full, and the text that is left. The
// text is one name, or names between commas or on lines of their own.
// A person's id names them too, as it is what Zulip's own pills copy.
// The input's suggestions tell what may be added.
export function items_from_text<T extends NamedItem>(
    text: string,
    get_suggestions: (query: string) => readonly T[],
    get_user_name: (user_id: number) => string | undefined = () => undefined,
): {items: T[]; rest: string} {
    const items = new Map<string, T>();
    const find_user = (user_id: number): T | undefined => {
        const name = get_user_name(user_id);
        return name === undefined
            ? undefined
            : get_suggestions(name).find(
                  (suggestion) => suggestion.type === "user" && suggestion.user.user_id === user_id,
              );
    };
    const add = (name: string): boolean => {
        const lower_name = name.toLowerCase();
        const item =
            get_suggestions(name).find((suggestion) =>
                item_names(suggestion).some((item_name) => item_name?.toLowerCase() === lower_name),
            ) ?? (is_numeric_string(name) ? find_user(Number(name)) : undefined);
        if (item === undefined) {
            return false;
        }
        items.set(item_key(item), item);
        return true;
    };
    const names = text
        .split(/[\n,]/)
        .map((name) => name.trim())
        .filter((name) => name !== "");
    // A name can have commas itself.
    const rest: string[] = [];
    if (names.length < 2 || !add(text.trim())) {
        for (let index = 0; index < names.length; index += 1) {
            const name = names[index]!;
            if (add(name)) {
                continue;
            }
            const next_name = names[index + 1];
            if (next_name !== undefined && add(`${name}, ${next_name}`)) {
                index += 1;
            } else {
                rest.push(name);
            }
        }
    }
    return {items: items.values().toArray(), rest: rest.join(", ")};
}

// The input's text after a paste. An input of one line would leave
// out the line breaks, which separate names.
export function text_after_paste(event: ClipboardEvent): string | undefined {
    const input = event.currentTarget;
    const pasted = event.clipboardData?.getData("text/plain");
    if (!(input instanceof HTMLInputElement) || pasted === undefined) {
        return undefined;
    }
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    return input.value.slice(0, start) + pasted + input.value.slice(end);
}
