// Example channel folders.

import type {ChannelFolder} from "../../src/state/types.ts";

export function make_channel_folder(fields: Partial<ChannelFolder> & {id: number}): ChannelFolder {
    return {
        name: `folder ${fields.id}`,
        description: "",
        rendered_description: "",
        order: fields.id,
        is_archived: false,
        ...fields,
    };
}
