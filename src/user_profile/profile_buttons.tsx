// What the current user can do with the person of a profile: write to
// them, see what they sent, and four smaller buttons to mention them,
// copy the profile's link, mute them and manage them. Zulip has most
// of these on the user card only.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, flush} from "solid-js";

import {reply_mentioning} from "../compose/compose_reply.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {Button, ButtonLink} from "../controls/button.tsx";
import {create_copied_state} from "../controls/copied_state.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {
    AtSignIcon,
    CheckIcon,
    EyeIcon,
    EyeOffIcon,
    LinkIcon,
    MessageSquareIcon,
    SendDirectMessageIcon,
    SmileIcon,
    UserCogIcon,
} from "../icons.tsx";
import {feed_selection} from "../message_feed/message_selection.ts";
import {is_user_muted} from "../muted_users.ts";
import {user_can_direct_message} from "../people.ts";
import {MuteUserConfirm} from "../popovers/mute_user_confirm.tsx";
import {focus_first_item} from "../popovers/popover.tsx";
import {
    sent_by_hash,
    start_direct_message,
    user_dm_hash,
} from "../popovers/start_direct_message.ts";
import {user_mention_syntax} from "../popovers/user_card_data.ts";
import {close_overlay} from "../routing/history_depth.ts";
import {use_app} from "../state/app_context.ts";
import type {Message, User} from "../state/types.ts";
import {has_user_status} from "../user_status/status_emoji.ts";
import {user_status_overlay} from "../user_status/user_status_dialog.tsx";

import {manage_tab_label} from "./user_profile_data.ts";
import {opens_profile_as_modal} from "./user_profile_request.ts";
import {user_profile_hash} from "./user_profile_route.ts";

// An icon above one word, with the whole action as its tooltip.
function SmallAction(props: {
    icon: IconComponent;
    text: string;
    label: string;
    pressed?: boolean | undefined;
    button_ref?: (button: HTMLButtonElement) => void;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            ref={(button) => props.button_ref?.(button)}
            type="button"
            class="user-profile-action"
            aria-label={props.label}
            aria-pressed={
                props.pressed === undefined ? undefined : props.pressed ? "true" : "false"
            }
            data-tooltip={props.label}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.icon({class: "user-profile-action-icon"})}
            <span class="user-profile-action-text">{props.text}</span>
        </button>
    );
}

function CopyLinkAction(props: {user: User}): JSX.Element {
    const {state} = use_app();
    const {copied, copy} = create_copied_state();
    return (
        <SmallAction
            icon={copied() ? CheckIcon : LinkIcon}
            text={copied() ? $t({defaultMessage: "Copied!"}) : $t({defaultMessage: "Copy link"})}
            label={$t({defaultMessage: "Copy link to profile"})}
            on_click={() => {
                void (async () => {
                    try {
                        await copy(
                            `${state.realm.realm_url}/${user_profile_hash(props.user.user_id)}`,
                        );
                    } catch {
                        // The browser refused; nothing was copied.
                    }
                })();
            }}
        />
    );
}

export function ProfileButtons(props: {
    user: User;
    can_manage: boolean;
    managing: boolean;
    on_manage: () => void;
    on_close: () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const user = (): User => props.user;
    const is_me = (): boolean => user().user_id === state.current_user_id;
    const is_muted = (): boolean => is_user_muted(state, user().user_id);
    const dm_hash = (): string => user_dm_hash(state, user().user_id);
    const [asking_to_mute, set_asking_to_mute] = createSignal(false);
    let mute_button: HTMLButtonElement | undefined;
    let mute_question: HTMLDivElement | undefined;
    // The question takes the button's place, and the focus with it.
    function ask_to_mute(): void {
        set_asking_to_mute(true);
        focus_first_item(() => mute_question);
    }
    function stop_asking_to_mute(): void {
        set_asking_to_mute(false);
        flush();
        mute_button?.focus();
    }
    // A mention goes into a reply in the conversation behind the
    // profile. Over the channels, groups and settings there is none.
    const message_behind = (): Message | undefined => {
        const message_id = feed_selection(state).selected_id();
        return message_id === undefined || opens_profile_as_modal(window.location.hash)
            ? undefined
            : state.messages[message_id];
    };

    async function mention(message: Message): Promise<void> {
        const text = user_mention_syntax(state, user());
        await close_overlay();
        reply_mentioning({message, mention: text, state, compose: compose_controller(state)});
    }

    async function set_muted(muted: boolean): Promise<void> {
        await report_failure(state, actions.set_user_muted(user().user_id, muted));
    }

    return (
        <Show when={!state.is_spectator}>
            <div class="user-profile-buttons">
                <Show when={is_me()}>
                    <Show when={!props.can_manage}>
                        <ButtonLink
                            variant="primary"
                            href="#settings/profile"
                            onClick={(event) => {
                                event.preventDefault();
                                props.on_close();
                                window.location.hash = "#settings/profile";
                            }}
                        >
                            {$t({defaultMessage: "Edit profile"})}
                        </ButtonLink>
                    </Show>
                    <Button
                        variant="secondary"
                        onClick={() => {
                            user_status_overlay(state).set_open(true);
                        }}
                    >
                        <SmileIcon class="user-profile-button-icon" />
                        {has_user_status(state, user().user_id)
                            ? $t({defaultMessage: "Edit status"})
                            : $t({defaultMessage: "Set status"})}
                    </Button>
                </Show>
                <Show
                    when={
                        !is_me() &&
                        user().is_active &&
                        user_can_direct_message([user().user_id], state)
                    }
                >
                    <Button
                        variant="primary"
                        onClick={() => {
                            void start_direct_message(state, [user().user_id]);
                        }}
                    >
                        <SendDirectMessageIcon class="user-profile-button-icon" />
                        {$t({defaultMessage: "Message"})}
                    </Button>
                </Show>
                <Show when={!is_me() && !user().is_active}>
                    <ButtonLink variant="secondary" href={dm_hash()}>
                        {$t({defaultMessage: "View direct messages"})}
                    </ButtonLink>
                </Show>
                <ButtonLink variant="secondary" href={sent_by_hash(dm_hash())}>
                    <MessageSquareIcon class="user-profile-button-icon" />
                    {$t({defaultMessage: "View messages sent"})}
                </ButtonLink>
            </div>
            <Show
                when={asking_to_mute() && !is_muted()}
                fallback={
                    <div class="user-profile-actions">
                        <Show when={!is_me() ? message_behind() : undefined}>
                            {(message) => (
                                <SmallAction
                                    icon={AtSignIcon}
                                    text={$t({defaultMessage: "Mention"})}
                                    label={
                                        user().is_bot
                                            ? $t({defaultMessage: "Reply mentioning bot"})
                                            : $t({defaultMessage: "Reply mentioning user"})
                                    }
                                    on_click={() => {
                                        void mention(message());
                                    }}
                                />
                            )}
                        </Show>
                        <CopyLinkAction user={user()} />
                        <Show when={!is_me()}>
                            <SmallAction
                                icon={is_muted() ? EyeIcon : EyeOffIcon}
                                text={
                                    is_muted()
                                        ? $t({defaultMessage: "Unmute"})
                                        : $t({defaultMessage: "Mute"})
                                }
                                label={
                                    user().is_bot
                                        ? is_muted()
                                            ? $t({defaultMessage: "Unmute this bot"})
                                            : $t({defaultMessage: "Mute this bot"})
                                        : is_muted()
                                          ? $t({defaultMessage: "Unmute this user"})
                                          : $t({defaultMessage: "Mute this user"})
                                }
                                button_ref={(button) => {
                                    mute_button = button;
                                }}
                                on_click={() => {
                                    if (is_muted()) {
                                        void set_muted(false);
                                    } else {
                                        ask_to_mute();
                                    }
                                }}
                            />
                        </Show>
                        <Show when={props.can_manage}>
                            <SmallAction
                                icon={UserCogIcon}
                                text={
                                    is_me()
                                        ? $t({defaultMessage: "Edit"})
                                        : $t({defaultMessage: "Manage"})
                                }
                                label={manage_tab_label(state, user())}
                                pressed={props.managing}
                                on_click={props.on_manage}
                            />
                        </Show>
                    </div>
                }
            >
                {/* As on the user card, muting asks first. */}
                <div
                    ref={(element) => {
                        mute_question = element;
                    }}
                >
                    <MuteUserConfirm
                        user={user()}
                        on_cancel={stop_asking_to_mute}
                        on_confirm={() => {
                            stop_asking_to_mute();
                            void set_muted(true);
                        }}
                    />
                </div>
            </Show>
        </Show>
    );
}
