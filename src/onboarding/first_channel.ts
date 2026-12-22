// The channel that the user last created here, for the dialog that
// says how to go back to its settings, which shows for their first, as
// zulip/zulip's stream_create.ts (Apache-2.0).

import {createSignal} from "solid-js";

const [created_channel_id, set_created_channel_id] = createSignal<number | undefined>(undefined);

export {created_channel_id, set_created_channel_id};
