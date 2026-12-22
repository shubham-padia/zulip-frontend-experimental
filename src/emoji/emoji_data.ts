// The emoji a user can pick or type: the Unicode emoji the server
// knows, in the categories of the emoji picker, and the
// organization's custom emoji. Adapted from zulip/zulip's
// web/src/emoji.ts and emoji_picker.ts (Apache-2.0).

import * as z from "zod/mini";

import type {RealmEmoji} from "../state/types.ts";

import emoji_catalog from "./emoji_catalog.json";

// The data at the register response's server_emoji_data_url: the
// names of each Unicode emoji the server accepts, by emoji code,
// canonical name first. See https://zulip.com/api/register-queue.
export const server_emoji_data_schema = z.object({
    code_to_names: z.record(z.string(), z.array(z.string())),
});
export type ServerEmojiData = z.infer<typeof server_emoji_data_schema>;

export async function fetch_server_emoji_data(
    url: string,
    signal?: AbortSignal,
): Promise<ServerEmojiData> {
    const response = await fetch(url, signal === undefined ? {} : {signal});
    if (!response.ok) {
        throw new Error(`Emoji data request failed with HTTP ${response.status}.`);
    }
    return z.parse(server_emoji_data_schema, await response.json());
}

export type EmojiDict =
    | {
          is_realm_emoji: false;
          name: string;
          // Every name of the emoji, sorted, so that searches show the
          // name that the web app shows, whose list is sorted.
          aliases: string[];
          emoji_code: string;
      }
    | {
          is_realm_emoji: true;
          name: string;
          aliases: string[];
          // The custom emoji's id, or "zulip" for the Zulip emoji.
          emoji_code: string;
          reaction_type: "realm_emoji" | "zulip_extra_emoji";
          url: string;
          still_url: string | null;
      };

// The Zulip logo emoji, which every server offers as though it were
// a custom emoji. Its path is not under the API, as in the web app,
// for consistency with server-rendered messages.
export const zulip_emoji: EmojiDict = {
    is_realm_emoji: true,
    name: "zulip",
    aliases: ["zulip"],
    emoji_code: "zulip",
    reaction_type: "zulip_extra_emoji",
    url: "/static/generated/emoji/images/emoji/unicode/zulip.png",
    still_url: null,
};

// The emoji picker's categories, in order. The catalog of Unicode
// emoji by category is Zulip's, bundled with the client, since the
// API does not give it.
const unicode_category_schema = z.enum([
    "Smileys & Emotion",
    "People & Body",
    "Animals & Nature",
    "Food & Drink",
    "Activities",
    "Travel & Places",
    "Objects",
    "Symbols",
    "Flags",
]);
export type EmojiCategoryName = z.infer<typeof unicode_category_schema> | "Custom";

const catalog_schema = z.record(unicode_category_schema, z.array(z.string()));
const unicode_catalog = z.parse(catalog_schema, emoji_catalog);

export type EmojiData = {
    // Each emoji, by its canonical name. A custom emoji replaces a
    // Unicode emoji of the same name.
    emojis_by_name: Map<string, EmojiDict>;
    // The categories of the emoji picker, with their emoji, Custom
    // last, leaving out empty ones.
    categories: {name: EmojiCategoryName; emojis: EmojiDict[]}[];
    // The canonical name of each Unicode emoji, by emoji code.
    name_by_code: Map<string, string>;
};

export function build_emoji_data(
    server_data: ServerEmojiData,
    realm_emoji: Record<string, RealmEmoji>,
): EmojiData {
    const emojis_by_name = new Map<string, EmojiDict>();
    const name_by_code = new Map<string, string>();
    const unicode_categories = unicode_category_schema.options.map(
        (category): EmojiData["categories"][number] => {
            const emojis: EmojiDict[] = [];
            const emoji_codes = unicode_catalog[category];
            for (const emoji_code of emoji_codes) {
                const names = server_data.code_to_names[emoji_code];
                const name = names?.[0];
                if (names !== undefined && name !== undefined) {
                    const emoji: EmojiDict = {
                        is_realm_emoji: false,
                        name,
                        aliases: names.toSorted(),
                        emoji_code,
                    };
                    emojis.push(emoji);
                    name_by_code.set(emoji_code, name);
                    emojis_by_name.set(name, emoji);
                }
            }
            return {name: category, emojis};
        },
    );

    const custom: EmojiDict[] = [];
    for (const emoji of Object.values(realm_emoji)) {
        if (!emoji.deactivated) {
            custom.push({
                is_realm_emoji: true,
                name: emoji.name,
                aliases: [emoji.name],
                emoji_code: emoji.id,
                reaction_type: "realm_emoji",
                url: emoji.source_url,
                still_url: emoji.still_url,
            });
        }
    }
    custom.push(zulip_emoji);
    for (const emoji of custom) {
        emojis_by_name.set(emoji.name, emoji);
    }

    // A Unicode emoji whose name a custom emoji took leaves the
    // picker, as in the web app.
    const custom_category: EmojiData["categories"][number] = {name: "Custom", emojis: custom};
    const categories = [
        ...unicode_categories.map(({name, emojis}) => ({
            name,
            emojis: emojis.filter((emoji) => emojis_by_name.get(emoji.name) === emoji),
        })),
        custom_category,
    ].filter((category) => category.emojis.length > 0);
    return {emojis_by_name, categories, name_by_code};
}

// What a reaction or the Markdown processor needs to name an emoji.
export function emoji_reaction_details(emoji: EmojiDict): {
    emoji_name: string;
    emoji_code: string;
    reaction_type: "unicode_emoji" | "realm_emoji" | "zulip_extra_emoji";
} {
    return {
        emoji_name: emoji.name,
        emoji_code: emoji.emoji_code,
        reaction_type: emoji.is_realm_emoji ? emoji.reaction_type : "unicode_emoji",
    };
}
