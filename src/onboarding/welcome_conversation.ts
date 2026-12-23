// A new user's first visit opens the direct messages from Welcome
// Bot, as zulip/zulip's web/src/onboarding_steps.ts (Apache-2.0).

import {find_welcome_bot} from "../people.ts";
import {hash_or_home_view, home_view_hash} from "../routing/home_view.ts";
import {open_narrow} from "../routing/open_view.ts";
import type {AppContextValue} from "../state/app_context.ts";

const welcome_conversation_step = "narrow_to_dm_with_welcome_bot_new_user";

export async function open_welcome_conversation(
    {state, actions}: Pick<AppContextValue, "state" | "actions">,
    terms_accepted: Promise<undefined>,
): Promise<void> {
    if (state.one_time_notices[welcome_conversation_step] !== true) {
        return;
    }
    const welcome_bot = find_welcome_bot(state);
    // A link to another view takes precedence.
    if (
        welcome_bot !== undefined &&
        hash_or_home_view(window.location.hash, state) === home_view_hash(state)
    ) {
        open_narrow(state, {kind: "dm", user_ids: [welcome_bot.user_id]});
    }
    // Someone whose account was imported or created for them accepts the
    // terms of service first, on another page. The conversation opens
    // when they come back.
    await terms_accepted;
    try {
        await actions.mark_one_time_notice_as_read(welcome_conversation_step);
    } catch {
        // The next visit opens the conversation again.
    }
}
