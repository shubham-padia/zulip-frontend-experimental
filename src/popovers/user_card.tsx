// The user card, as zulip/zulip's user_card_popover.hbs
// (Apache-2.0), in the Frosted look of the prototype's .ucard. It
// opens from a message's avatar or sender name, and from a user in
// the user list, with the items this client supports.

import "./user_card.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {PresenceDot} from "../controls/presence_dot.tsx";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";
import {$t} from "../i18n.ts";
import {BotIcon, MessageSquareIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {presence_status} from "../state/presence.ts";
import type {User} from "../state/types.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";
import {LargeAvatar} from "../user_profile/large_avatar.tsx";

import type {PopoverFrame} from "./popover.tsx";
import {Popover, PopoverMenuItem} from "./popover.tsx";
import {UserCardActions, sent_by_hash, user_dm_hash} from "./user_card_actions.tsx";
import {UserCardDetails} from "./user_card_details.tsx";

// The card of a user without a profile: a deleted one, of whom only
// the name is left, or one that the client does not know, such as one
// that the organization's settings keep the current user from seeing.
// As user_card_popover_for_deleted_user.hbs and
// user_card_popover_for_unknown_user.hbs.
function UserCardWithoutProfile(
    props: PopoverFrame & {
        user_id: number;
        deleted_user: User | undefined;
    },
): JSX.Element {
    const {state} = use_app();
    const name = (): string =>
        props.deleted_user?.full_name ?? $t({defaultMessage: "Unknown user"});
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={name()}
            role="dialog"
            class="user-card"
            on_close={props.on_close}
        >
            <div class="user-card-header">
                <span class="user-card-avatar-container">
                    <UserPicture class="user-card-avatar" user_id={props.user_id} />
                </span>
                <div class="user-card-header-text">
                    <div class="user-card-name">
                        {name()}
                        <Show when={props.deleted_user?.is_bot}>
                            <BotIcon class="user-card-bot-icon" />
                        </Show>
                    </div>
                    <Show when={props.deleted_user}>
                        <div class="user-card-role">
                            {$t({defaultMessage: "This user has been deleted."})}
                        </div>
                    </Show>
                </div>
            </div>
            <Show when={props.deleted_user === undefined && !state.is_spectator}>
                <div
                    class="user-card-actions"
                    role="menu"
                    aria-label={$t({defaultMessage: "User actions"})}
                >
                    <PopoverMenuItem
                        icon={MessageSquareIcon}
                        label={$t({defaultMessage: "View messages sent"})}
                        href={sent_by_hash(user_dm_hash(state, props.user_id))}
                    />
                </div>
            </Show>
        </Popover>
    );
}

export function UserCard(
    props: PopoverFrame & {
        user_id: number;
        // The message the card opened from, if any.
        message_id?: number | undefined;
        // Shows another user's card in place of this one.
        on_show_user: (user_id: number) => void;
    },
): JSX.Element {
    const {state} = use_app();
    const user = createMemo(() => state.users[props.user_id]);
    // As in the user list, bots have none.
    const presence = createMemo(() => {
        const shown = user();
        return shown === undefined || state.is_spectator || shown.is_bot || !shown.is_active
            ? undefined
            : presence_status(state, shown.user_id);
    });
    return (
        <Show
            when={user()?.is_deleted === true ? undefined : user()}
            fallback={
                <UserCardWithoutProfile
                    user_id={props.user_id}
                    deleted_user={user()}
                    anchor={props.anchor}
                    placement={props.placement}
                    on_close={props.on_close}
                />
            }
        >
            {(shown_user) => (
                <Popover
                    anchor={props.anchor}
                    placement={props.placement}
                    label={shown_user().full_name}
                    role="dialog"
                    class="user-card"
                    on_close={props.on_close}
                    closes_on_key={(event) =>
                        // As the web app, u closes a card opened from a
                        // message, as it opens the selected message's
                        // sender's card.
                        props.message_id !== undefined &&
                        hotkey_name(event, has_mac_keyboard()) === "U"
                    }
                >
                    <div class="user-card-banner" />
                    <div class="user-card-person">
                        <span
                            class={[
                                "user-card-picture",
                                {"presence-holder": presence() !== undefined},
                            ]}
                        >
                            <LargeAvatar
                                user={shown_user()}
                                class={[
                                    "user-card-avatar",
                                    {"user-card-avatar-guest": shown_user().is_guest},
                                ]}
                            />
                            <Show when={presence()}>
                                {(status) => <PresenceDot status={status()} />}
                            </Show>
                        </span>
                        <div class="user-card-name">
                            {shown_user().full_name}
                            {/* As the web app, the avatar always marks
                                    a guest, and the name only where the
                                    organization asks for it. */}
                            <Show
                                when={
                                    shown_user().is_guest &&
                                    state.realm.realm_enable_guest_user_indicator
                                }
                            >
                                <i class="user-card-guest-indicator">
                                    {$t({defaultMessage: "(guest)"})}
                                </i>
                            </Show>
                            <Show when={shown_user().is_bot}>
                                <BotIcon class="user-card-bot-icon" />
                            </Show>
                        </div>
                    </div>
                    <UserCardDetails user={shown_user()} on_show_user={props.on_show_user} />
                    <UserCardActions user={shown_user()} message_id={props.message_id} />
                </Popover>
            )}
        </Show>
    );
}
