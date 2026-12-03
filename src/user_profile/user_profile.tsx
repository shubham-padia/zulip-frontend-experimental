// The user profile, at "#user/{user_id}", as zulip/zulip's
// user_profile.ts and user_profile_modal.hbs (Apache-2.0): a user's
// details and custom profile fields, their channels and user groups,
// and for administrators and bot owners, a tab to manage them. It
// opens over the current view as an overlay, and closing it goes
// back to that view, as the web app's exit_overlay.

import "../rendered_markdown/rendered_markdown.css";
import "./user_profile.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
} from "solid-js";

import {parse_channels_hash} from "../channels/channels_route.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {BotIcon, CloseIcon, EditIcon} from "../icons.tsx";
import {last_seen_status} from "../popovers/user_card_data.ts";
import {emoji_code_to_text} from "../rendered_markdown/emoji.ts";
import {create_location_hash} from "../routing/narrow_route.ts";
import {parse_settings_hash} from "../settings/settings_sections.ts";
import {use_app} from "../state/app_context.ts";
import {presence_status} from "../state/presence.ts";
import type {User} from "../state/types.ts";

import {can_manage_profile, manage_tab_label, profile_role_text} from "./user_profile_data.ts";
import {CopyButton, UserProfileFields} from "./user_profile_fields.tsx";
import {UserChannelsTab, UserGroupsTab} from "./user_profile_lists.tsx";
import {UserProfileManage} from "./user_profile_manage.tsx";
import {parse_user_profile_hash, user_profile_hash} from "./user_profile_route.ts";

export type ProfileTab = "profile" | "channels" | "groups" | "manage";

// How often the local time and "Active ... ago" refresh.
const CLOCK_INTERVAL_MS = 30_000;

type ProfileRequest = {user_id: number; tab: ProfileTab};

// A profile opened over another overlay, which keeps its hash, as
// the web app opens the profile as a modal then.
const [modal_request, set_modal_request] = createSignal<ProfileRequest>();
// The tab that the next opened profile shows.
const [requested_tab, set_requested_tab] = createSignal<ProfileRequest>();

// The overlays that the profile opens over, as a modal, keeping
// their hash: the channels and settings overlays.
function is_overlay_hash(hash: string): boolean {
    return parse_channels_hash(hash) !== undefined || parse_settings_hash(hash) !== undefined;
}

// Opens a user's profile at a tab, as user_profile.show_user_profile.
export function open_user_profile(user_id: number, tab: ProfileTab = "profile"): void {
    if (is_overlay_hash(window.location.hash)) {
        set_modal_request({user_id, tab});
        return;
    }
    set_requested_tab({user_id, tab});
    window.location.hash = user_profile_hash(user_id);
}

function ProfileHeader(props: {
    user: User;
    now: Date;
    can_manage: boolean;
    on_manage: () => void;
}): JSX.Element {
    const {state} = use_app();
    const user = (): User => props.user;
    const status = createMemo(() => presence_status(state, user().user_id));
    const status_text = (): string | undefined => state.user_status_texts[user().user_id];
    const status_emoji = (): string | undefined => {
        const emoji = state.user_status_emoji[user().user_id];
        return emoji?.reaction_type === "unicode_emoji"
            ? emoji_code_to_text(emoji.emoji_code)
            : undefined;
    };
    const profile_url = (): string =>
        `${state.realm.realm_url}/${user_profile_hash(user().user_id)}`;
    return (
        <div class="user-profile-identity">
            <img
                class={["user-profile-avatar", {"user-profile-avatar-guest": user().is_guest}]}
                src={user().avatar_url ?? `/avatar/${user().user_id}`}
                alt=""
            />
            <div class="user-profile-identity-text">
                <div class="user-profile-name-row">
                    <Show when={user().is_active && !user().is_bot}>
                        <span
                            class={["user-profile-presence", `user-profile-presence-${status()}`]}
                            data-tooltip={last_seen_status(state, user().user_id, props.now)}
                            aria-hidden="true"
                        />
                    </Show>
                    <Show when={user().is_bot}>
                        <BotIcon class="user-profile-bot-icon" />
                    </Show>
                    <span class="user-profile-name">{user().full_name}</span>
                    <span class="user-profile-header-actions">
                        <CopyButton
                            text={profile_url()}
                            label={$t({defaultMessage: "Copy link to profile"})}
                            is_link
                        />
                        <Show when={props.can_manage}>
                            <button
                                type="button"
                                class="user-profile-copy"
                                aria-label={manage_tab_label(state, user())}
                                data-tooltip={manage_tab_label(state, user())}
                                onClick={() => {
                                    props.on_manage();
                                }}
                            >
                                <EditIcon class="user-profile-copy-icon" />
                            </button>
                        </Show>
                    </span>
                </div>
                <div class="user-profile-role-line">
                    <span class="user-profile-role-badge">{profile_role_text(user())}</span>
                    <Switch>
                        <Match when={!user().is_active}>
                            <span class="user-profile-deactivated">
                                {user().is_bot
                                    ? $t({defaultMessage: "This bot has been deactivated."})
                                    : $t({defaultMessage: "This user has been deactivated."})}
                            </span>
                        </Match>
                        <Match when={!user().is_bot}>
                            <span class="user-profile-last-seen">
                                {last_seen_status(state, user().user_id, props.now)}
                            </span>
                        </Match>
                    </Switch>
                </div>
                <Show when={status_text() !== undefined || status_emoji() !== undefined}>
                    <div class="user-profile-status">
                        <Show when={status_emoji()}>
                            {(emoji) => (
                                <span class="user-profile-status-emoji" aria-hidden="true">
                                    {emoji()}
                                </span>
                            )}
                        </Show>
                        <span class="user-profile-status-text">{status_text()}</span>
                    </div>
                </Show>
            </div>
        </div>
    );
}

function ProfileTabs(props: {
    tabs: {tab: ProfileTab; label: string}[];
    current: ProfileTab;
    panel_id: string;
    on_select: (tab: ProfileTab) => void;
}): JSX.Element {
    const buttons: HTMLButtonElement[] = [];
    // As the web app's components.toggle, the arrow keys move between
    // tabs.
    const move = (step: number): void => {
        const index = props.tabs.findIndex((item) => item.tab === props.current);
        const next = props.tabs[(index + step + props.tabs.length) % props.tabs.length];
        if (next !== undefined) {
            props.on_select(next.tab);
            buttons[props.tabs.indexOf(next)]?.focus();
        }
    };
    return (
        <div
            class="user-profile-tabs"
            role="tablist"
            aria-label={$t({defaultMessage: "Profile sections"})}
            onKeyDown={(event) => {
                if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                    event.preventDefault();
                    move(event.key === "ArrowRight" ? 1 : -1);
                }
            }}
        >
            <For each={props.tabs}>
                {(item, index) => (
                    <button
                        ref={(element) => {
                            buttons[index()] = element;
                        }}
                        type="button"
                        role="tab"
                        class="user-profile-tab"
                        data-tab={item.tab}
                        aria-selected={item.tab === props.current ? "true" : "false"}
                        aria-controls={props.panel_id}
                        tabindex={item.tab === props.current ? 0 : -1}
                        onClick={() => {
                            props.on_select(item.tab);
                        }}
                    >
                        {item.label}
                    </button>
                )}
            </For>
        </div>
    );
}

function ProfileBody(props: {
    user: User;
    initial_tab: ProfileTab;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    const user = (): User => props.user;
    const [now, set_now] = createSignal(new Date());
    onSettled(() => {
        const timer = setInterval(() => {
            set_now(new Date());
        }, CLOCK_INTERVAL_MS);
        return () => {
            clearInterval(timer);
        };
    });
    const can_manage = createMemo(() => can_manage_profile(state, user()));
    const tabs = createMemo((): {tab: ProfileTab; label: string}[] => [
        {tab: "profile", label: $t({defaultMessage: "Profile"})},
        {tab: "channels", label: $t({defaultMessage: "Channels"})},
        {tab: "groups", label: $t({defaultMessage: "User groups"})},
        ...(can_manage() ? [{tab: "manage" as const, label: manage_tab_label(state, user())}] : []),
    ]);
    const [selected, set_selected] = createSignal<ProfileTab>(props.initial_tab);
    // The manage tab goes away if the current user loses the
    // permission, such as when an administrator is demoted.
    const tab = (): ProfileTab =>
        tabs().some((item) => item.tab === selected()) ? selected() : "profile";
    createEffect(
        () => {
            const request = requested_tab();
            return request?.user_id === user().user_id ? request.tab : undefined;
        },
        (requested) => {
            if (requested !== undefined) {
                set_selected(requested);
                set_requested_tab(undefined);
            }
        },
    );
    const panel_id = createUniqueId();
    return (
        <>
            <ProfileHeader
                user={user()}
                now={now()}
                can_manage={can_manage()}
                on_manage={() => {
                    set_selected("manage");
                }}
            />
            <ProfileTabs
                tabs={tabs()}
                current={tab()}
                panel_id={panel_id}
                on_select={set_selected}
            />
            <div id={panel_id} class="user-profile-panel" role="tabpanel" data-tab={tab()}>
                <Switch>
                    <Match when={tab() === "profile"}>
                        <UserProfileFields user={user()} now={now()} />
                    </Match>
                    <Match when={tab() === "channels"}>
                        <UserChannelsTab user={user()} />
                    </Match>
                    <Match when={tab() === "groups"}>
                        <UserGroupsTab user={user()} />
                    </Match>
                    <Match when={tab() === "manage"}>
                        <UserProfileManage user={user()} on_cancel={props.on_close} />
                    </Match>
                </Switch>
            </div>
        </>
    );
}

function UserProfileDialog(props: {
    user_id: number;
    initial_tab: ProfileTab;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    const title_id = createUniqueId();
    const user = createMemo(() =>
        Number.isNaN(props.user_id) ? undefined : state.users[props.user_id],
    );
    let dialog: HTMLDialogElement | undefined;
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay,
        while_typing: true,
        overlay: () => dialog,
        run() {
            props.on_close();
            return true;
        },
    });
    onSettled(() => {
        const element = dialog!;
        const opener = document.activeElement;
        try {
            element.showModal();
        } catch {
            // Without showModal, as in the unit tests' DOM, it opens
            // in place.
            element.open = true;
        }
        element.querySelector<HTMLElement>(".user-profile-tab[aria-selected='true']")?.focus();
        return () => {
            if (opener instanceof HTMLElement && opener.isConnected) {
                opener.focus();
            }
        };
    });
    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class={["user-profile", {"user-profile-not-found": user() === undefined}]}
            aria-labelledby={title_id}
            onCancel={(event) => {
                event.preventDefault();
                props.on_close();
            }}
            onClick={(event) => {
                // The panel fills the dialog, so a click on the dialog
                // itself is on the backdrop.
                if (event.target === event.currentTarget) {
                    props.on_close();
                }
            }}
        >
            <div class="user-profile-sheet">
                <button
                    type="button"
                    class="user-profile-close"
                    aria-label={$t({defaultMessage: "Close"})}
                    onClick={() => {
                        props.on_close();
                    }}
                >
                    <CloseIcon class="user-profile-close-icon" />
                </button>
                <Show
                    when={user()}
                    fallback={
                        <div class="user-profile-error">
                            <h2 id={title_id} class="user-profile-error-title">
                                {$t({defaultMessage: "No user found"})}
                            </h2>
                            <p class="user-profile-error-text">
                                {$t({
                                    defaultMessage:
                                        "Either this user does not exist, or you do not have access to their profile.",
                                })}
                            </p>
                            <div class="user-profile-error-buttons">
                                <button
                                    type="button"
                                    class="user-profile-button"
                                    onClick={() => {
                                        props.on_close();
                                    }}
                                >
                                    {$t({defaultMessage: "Close"})}
                                </button>
                            </div>
                        </div>
                    }
                >
                    {(shown_user) => (
                        <>
                            <h2 id={title_id} class="user-profile-visually-hidden">
                                {shown_user().full_name}
                            </h2>
                            <ProfileBody
                                user={shown_user()}
                                initial_tab={props.initial_tab}
                                on_close={props.on_close}
                            />
                        </>
                    )}
                </Show>
            </div>
        </dialog>
    );
}

// Shows the profile while the location is a #user URL, or when
// open_user_profile opened it over another overlay. It is always
// mounted, to remember the view behind the profile.
export function UserProfileOverlay(): JSX.Element {
    const hash = create_location_hash();
    const route_user_id = createMemo(() => parse_user_profile_hash(hash())?.user_id);
    const view_hash = createMemo<string>((previous = "") =>
        parse_user_profile_hash(hash()) === undefined && !is_overlay_hash(hash())
            ? hash()
            : previous,
    );
    // A modal profile closes when its overlay does.
    createEffect(
        () => !is_overlay_hash(hash()),
        (overlay_closed) => {
            if (overlay_closed) {
                set_modal_request(undefined);
            }
        },
    );
    const shown = createMemo((): ProfileRequest | undefined => {
        const request = modal_request();
        if (request !== undefined) {
            return request;
        }
        const user_id = route_user_id();
        if (user_id === undefined) {
            return undefined;
        }
        const tab = requested_tab();
        return {user_id, tab: tab?.user_id === user_id ? tab.tab : "profile"};
    });
    // Another user's profile replaces the open one.
    const shown_user_id = createMemo(() => shown()?.user_id);
    return (
        <Show when={shown_user_id() !== undefined ? {user_id: shown_user_id()} : undefined} keyed>
            {(current) => (
                <UserProfileDialog
                    user_id={current.user_id ?? NaN}
                    initial_tab={shown()?.tab ?? "profile"}
                    on_close={() => {
                        if (modal_request() !== undefined) {
                            set_modal_request(undefined);
                            return;
                        }
                        window.location.hash = view_hash() === "" ? "#feed" : view_hash();
                    }}
                />
            )}
        </Show>
    );
}
