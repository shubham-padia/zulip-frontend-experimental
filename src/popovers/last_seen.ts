// When a user was last active, and what time it is for them, as the user
// card and an empty conversation say it.

import type {Accessor} from "solid-js";
import {createMemo, createSignal, onSettled, untrack} from "solid-js";

import {create_clock} from "../clock.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {User} from "../state/types.ts";

import {get_user_time, needs_presence_fetch, user_last_seen_time_status} from "./user_card_data.ts";

// How often the local time and "Active ... ago" refresh.
const CLOCK_INTERVAL_MS = 30_000;

export function create_last_seen(user: Accessor<User>): {
    last_seen_text: Accessor<string>;
    // Undefined when it is unknown.
    local_time: Accessor<string | undefined>;
} {
    const {state, actions} = use_app();
    const {now, update: update_now} = create_clock(CLOCK_INTERVAL_MS);

    // As the web app's user card, it says "Loading…" while it asks the
    // server when a user the client knows no activity of was last
    // active. Untracked: only showing the user asks.
    const fetches_presence = untrack(() => needs_presence_fetch(state, user()));
    const [presence_loading, set_presence_loading] = createSignal(fetches_presence);
    async function load_presence(): Promise<void> {
        try {
            await actions.load_user_presence(user().user_id);
        } catch {
            // As the web app, it then says what is known.
        } finally {
            // The answer may be of activity after the user was shown.
            update_now();
            set_presence_loading(false);
        }
    }
    onSettled(() => {
        if (fetches_presence) {
            void load_presence();
        }
    });

    return {
        last_seen_text: () =>
            presence_loading()
                ? $t({defaultMessage: "Loading…"})
                : user_last_seen_time_status(state, user().user_id, now()),
        local_time: createMemo(() =>
            get_user_time(user(), now(), state.user_settings.twenty_four_hour_time),
        ),
    };
}
