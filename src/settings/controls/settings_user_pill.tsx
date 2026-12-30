// A user's avatar and name in a settings table, as zulip/zulip's
// user_display_only_pill.hbs (Apache-2.0): "(you)" after the current
// user, a label after bots, and a mark after deactivated users. It
// opens the user's card.

import "./settings_user_pill.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {PersonLabel} from "../../controls/person_label.tsx";
import {$t} from "../../i18n.ts";
import {DeactivatedIcon} from "../../icons.tsx";
import {CardButton} from "../../popovers/card_button.tsx";
import {use_app} from "../../state/app_context.ts";
import {UserPicture} from "../../user_picture/user_picture.tsx";

// What stands in a pill, for a button that does something else.
export function UserPillContent(props: {
    user_id: number;
    // Whether "(you)" follows the current user's name.
    mark_current_user: boolean;
    // Not where the picture stands beside the name and another line.
    has_picture?: boolean | undefined;
}): JSX.Element {
    const {state} = use_app();
    const user = (): (typeof state.users)[number] | undefined => state.users[props.user_id];
    return (
        <>
            <Show when={props.has_picture !== false}>
                <UserPicture
                    class="settings-user-pill-avatar"
                    user_id={props.user_id}
                    loading="lazy"
                />
            </Show>
            <span
                dir="auto"
                class={[
                    "settings-user-pill-name",
                    {"deactivated-person-name": user()?.is_active === false},
                ]}
            >
                {user()?.full_name ?? $t({defaultMessage: "Unknown user"})}
            </span>
            <Show when={props.mark_current_user && props.user_id === state.current_user_id}>
                <span class="settings-user-pill-you">{$t({defaultMessage: "(you)"})}</span>
            </Show>
            {/* The tables of people have a column for their roles. */}
            <PersonLabel person={{is_guest: false, is_bot: user()?.is_bot === true}} />
            <Show when={user()?.is_active === false}>
                <span
                    class="settings-user-pill-deactivated"
                    data-tooltip={$t({defaultMessage: "This user has been deactivated."})}
                >
                    <DeactivatedIcon class="settings-user-pill-mark-icon" />
                </span>
            </Show>
        </>
    );
}

export function SettingsUserPill(props: {
    user_id: number;
    // Whether "(you)" follows the current user's name; the web app's
    // bot tables leave it out of the Owner column.
    mark_current_user?: boolean;
    has_picture?: boolean;
}): JSX.Element {
    return (
        <CardButton card={{kind: "user_card", user_id: props.user_id}} class="settings-user-pill">
            <UserPillContent
                user_id={props.user_id}
                mark_current_user={props.mark_current_user !== false}
                has_picture={props.has_picture}
            />
        </CardButton>
    );
}
