// A small part of the dev server's emoji data at
// server_emoji_data_url, with names as the server gives them.

import type {ServerEmojiData} from "../../src/emoji/emoji_data.ts";
import type {RealmEmoji} from "../../src/state/types.ts";

export const server_emoji_data: ServerEmojiData = {
    code_to_names: {
        "1f600": ["grinning", "happy"],
        "1f604": ["smile"],
        "1f642": ["slight_smile"],
        "1f973": ["partying_face", "bday", "hooray"],
        "1f44d": ["+1", "thumbs_up", "like"],
        "2764": ["heart", "love", "love_you"],
        "1f419": ["octopus"],
        "1f389": ["tada"],
        "1f3b8": ["guitar"],
        "1f697": ["car"],
        "1f6e0": ["working_on_it", "hammer_and_wrench", "tools"],
        "1f4af": ["100", "hundred"],
        "2b50": ["star"],
        "1f1e9-1f1ea": ["flag_germany"],
        // Not in the bundled catalog, so not offered.
        e000: ["private_use"],
    },
};

export function make_realm_emoji(
    fields: Partial<RealmEmoji> & {id: string; name: string},
): RealmEmoji {
    return {
        source_url: `/user_avatars/2/emoji/images/${fields.id}.png`,
        still_url: null,
        deactivated: false,
        author_id: null,
        ...fields,
    };
}
