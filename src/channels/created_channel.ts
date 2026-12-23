// The channel that the user last created here without subscribing to
// it, whose settings then say that it was created, as zulip/zulip's
// stream_settings_ui.ts (Apache-2.0).

import {createSignal} from "solid-js";

const [unsubscribed_created_channel_id, set_unsubscribed_created_channel_id] = createSignal<
    number | undefined
>(undefined, {
    // The banner forgets it when it goes.
    ownedWrite: true,
});

export {unsubscribed_created_channel_id, set_unsubscribed_created_channel_id};
