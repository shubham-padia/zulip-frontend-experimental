// How long a message being edited can still be changed.

import {create_clock} from "../clock.ts";
import {use_app} from "../state/app_context.ts";

import {edit_seconds_left} from "./message_edit_timer.ts";

export type EditTimeLimit = {
    // Undefined without a limit.
    seconds_left: () => number | undefined;
    time_is_up: () => boolean;
    limit_seconds: () => number | null;
};

export function create_edit_time_limit(options: {
    // When the message was sent, or undefined if it is not edited.
    sent_at: () => number | undefined;
}): EditTimeLimit {
    const {state} = use_app();
    // The edit time limit, counted down each second, as Zulip's
    // message_edit_countdown_timer.
    const limit_seconds = (): number | null => state.realm.realm_message_content_edit_limit_seconds;
    const {now} = create_clock(1000);
    // Fixed when the form opens, as in Zulip, which then counts down.
    const opened_at = Date.now();
    const seconds_left = (): number | undefined => {
        const sent = options.sent_at();
        if (sent === undefined) {
            return undefined;
        }
        const at_open = edit_seconds_left(sent, limit_seconds(), opened_at);
        return at_open === undefined
            ? undefined
            : Math.max(0, at_open - Math.floor((now().getTime() - opened_at) / 1000));
    };
    const time_is_up = (): boolean => seconds_left() === 0;

    return {seconds_left, time_is_up, limit_seconds};
}
