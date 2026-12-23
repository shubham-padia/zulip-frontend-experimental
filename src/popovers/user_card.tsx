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
import {LargeAvatar} from "../user_profile/large_avatar.tsx";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import {UserCardActions, sent_by_hash, user_dm_hash} from "./user_card_actions.tsx";
import {user_hue} from "./user_card_data.ts";
import {UserCardDetails} from "./user_card_details.tsx";

// The card of a user the client does not know, such as one that the
// organization's settings keep the current user from seeing, as
// user_card_popover_for_unknown_user.hbs.
function UnknownUserCard(props: {
    user_id: number;
    sent_by_hash: string;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "Unknown user"})}
            role="dialog"
            class="user-card user-card-unknown"
            on_close={props.on_close}
        >
            <div class="user-card-header">
                <span class="user-card-avatar-container">
                    <img class="user-card-avatar" src={`/avatar/${props.user_id}`} alt="" />
                </span>
                <div class="user-card-header-text">
                    <div class="user-card-name">{$t({defaultMessage: "Unknown user"})}</div>
                </div>
            </div>
            <div
                class="user-card-actions"
                role="menu"
                aria-label={$t({defaultMessage: "User actions"})}
            >
                <PopoverMenuItem
                    icon={<MessageSquareIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "View messages sent"})}
                    href={props.sent_by_hash}
                />
            </div>
        </Popover>
    );
}

// The card of a deleted user, of whom only the name is left, as
// user_card_popover_for_deleted_user.hbs.
function DeletedUserCard(props: {
    user: User;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={props.user.full_name}
            role="dialog"
            class="user-card"
            on_close={props.on_close}
        >
            <div class="user-card-header">
                <span class="user-card-avatar-container">
                    <img
                        class="user-card-avatar"
                        src={props.user.avatar_url ?? `/avatar/${props.user.user_id}`}
                        alt=""
                    />
                </span>
                <div class="user-card-header-text">
                    <div class="user-card-name">
                        {props.user.full_name}
                        <Show when={props.user.is_bot}>
                            <BotIcon class="user-card-bot-icon" />
                        </Show>
                    </div>
                    <div class="user-card-role">
                        {$t({defaultMessage: "This user has been deleted."})}
                    </div>
                </div>
            </div>
        </Popover>
    );
}

export function UserCard(props: {
    user_id: number;
    // The message the card opened from, if any.
    message_id?: number | undefined;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    // Shows another user's card in place of this one.
    on_show_user: (user_id: number) => void;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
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
                <Show
                    when={user()}
                    fallback={
                        <UnknownUserCard
                            user_id={props.user_id}
                            sent_by_hash={sent_by_hash(user_dm_hash(state, props.user_id))}
                            anchor={props.anchor}
                            placement={props.placement}
                            on_close={props.on_close}
                        />
                    }
                >
                    {(deleted_user) => (
                        <DeletedUserCard
                            user={deleted_user()}
                            anchor={props.anchor}
                            placement={props.placement}
                            on_close={props.on_close}
                        />
                    )}
                </Show>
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
                    <div
                        class="user-card-banner"
                        style={{"--user-card-hue": user_hue(shown_user().user_id)}}
                    />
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
