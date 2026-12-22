// A user's avatar and name in a settings table, as zulip/zulip's
// user_display_only_pill.hbs (Apache-2.0): "(you)" after the current
// user, and marks after bots and deactivated users. It opens the
// user's card.

import "./settings_user_pill.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../../i18n.ts";
import {BotIcon, DeactivatedIcon} from "../../icons.tsx";
import {UserCardTrigger} from "../../popovers/user_card_trigger.tsx";
import {use_app} from "../../state/app_context.ts";

export function SettingsUserPill(props: {
    user_id: number;
    // Whether "(you)" follows the current user's name; the web app's
    // bot tables leave it out of the Owner column.
    mark_current_user?: boolean;
}): JSX.Element {
    const {state} = use_app();
    const user = (): (typeof state.users)[number] | undefined => state.users[props.user_id];
    return (
        <UserCardTrigger
            class="settings-user-pill settings-user-pill-button"
            user_id={props.user_id}
        >
            <img
                class="settings-user-pill-avatar"
                src={user()?.avatar_url ?? `/avatar/${props.user_id}`}
                alt=""
                loading="lazy"
            />
            <span dir="auto" class="settings-user-pill-name">
                {user()?.full_name ?? $t({defaultMessage: "Unknown user"})}
            </span>
            <Show
                when={props.mark_current_user !== false && props.user_id === state.current_user_id}
            >
                <span class="settings-user-pill-you">{$t({defaultMessage: "(you)"})}</span>
            </Show>
            <Show when={user()?.is_bot}>
                <span
                    class="settings-user-pill-bot"
                    role="img"
                    aria-label={$t({defaultMessage: "Bot"})}
                >
                    <BotIcon class="settings-user-pill-mark-icon" />
                </span>
            </Show>
            <Show when={user()?.is_active === false}>
                <span
                    class="settings-user-pill-deactivated"
                    data-tooltip={$t({defaultMessage: "This user has been deactivated."})}
                >
                    <DeactivatedIcon class="settings-user-pill-mark-icon" />
                </span>
            </Show>
        </UserCardTrigger>
    );
}
