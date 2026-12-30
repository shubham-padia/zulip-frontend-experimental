// The user profile, at "#user/{user_id}", as zulip/zulip's
// user_profile.ts and user_profile_modal.hbs (Apache-2.0): the user at
// the left, with the facts people look for most, and beside them,
// one below the other, the other details, their channels and their
// user groups. For administrators and bot owners, a form to manage
// them takes the place of these. It opens over the current view as an overlay, and closing it goes
// back to that view, as the web app's exit_overlay.

import "../rendered_markdown/rendered_markdown.css";
import "./user_profile.css";

import type {JSX} from "@solidjs/web";
import {
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
    untrack,
} from "solid-js";

import {create_clock} from "../clock.ts";
import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {PresenceDot} from "../controls/presence_dot.tsx";
import {$t} from "../i18n.ts";
import {BotIcon, CloseIcon} from "../icons.tsx";
import {OverlayModal} from "../layout/overlay_modal.tsx";
import {user_last_seen_time_status} from "../popovers/user_card_data.ts";
import {create_location_hash, view_hash_behind_overlay} from "../routing/narrow_route.ts";
import {use_app} from "../state/app_context.ts";
import {presence_status} from "../state/presence.ts";
import type {User} from "../state/types.ts";
import {get_status_emoji} from "../user_status/status_emoji.ts";
import {UserStatusEmoji} from "../user_status/user_status_emoji.tsx";

import {LargeAvatar} from "./large_avatar.tsx";
import {ProfileButtons} from "./profile_buttons.tsx";
import {UserChannelsSection} from "./user_channels_section.tsx";
import {UserGroupsSection} from "./user_groups_section.tsx";
import {can_manage_profile, manage_tab_label, profile_role_text} from "./user_profile_data.ts";
import {ProfileAbout, ProfileDetails, ProfileKeyFacts} from "./user_profile_fields.tsx";
import {UserProfileManage} from "./user_profile_manage.tsx";
import type {ProfileRequest, ProfileTab} from "./user_profile_request.ts";
import {
    modal_request,
    opens_profile_as_modal,
    requested_tab,
    set_modal_request,
    set_requested_tab,
} from "./user_profile_request.ts";
import {parse_user_profile_hash} from "./user_profile_route.ts";

// How often the local time and "Active ... ago" refresh.
const CLOCK_INTERVAL_MS = 30_000;

function ProfileHeader(props: {user: User; now: Date}): JSX.Element {
    const {state} = use_app();
    const user = (): User => props.user;
    const status = createMemo(() => presence_status(state, user().user_id));
    const status_text = (): string | undefined => state.user_status_texts[user().user_id];
    const has_status_emoji = (): boolean => get_status_emoji(state, user().user_id) !== undefined;
    return (
        <div class="user-profile-identity">
            <LargeAvatar
                user={user()}
                class={["user-profile-avatar", {"user-profile-avatar-guest": user().is_guest}]}
            />
            <div class="user-profile-identity-text">
                <div class="user-profile-name-row">
                    <Show when={user().is_active && !user().is_bot}>
                        <PresenceDot
                            status={status()}
                            tooltip={user_last_seen_time_status(state, user().user_id, props.now)}
                        />
                    </Show>
                    <Show when={user().is_bot}>
                        <BotIcon class="user-profile-bot-icon" />
                    </Show>
                    <span class="user-profile-name">{user().full_name}</span>
                </div>
                <div class="user-profile-role-line">
                    <span class="user-profile-role-badge">{profile_role_text(user())}</span>
                    <Switch>
                        <Match when={!user().is_active}>
                            <span class="user-profile-deactivated">
                                {user().is_bot
                                    ? $t({defaultMessage: "This bot has been deactivated."})
                                    : user().is_deleted
                                      ? $t({defaultMessage: "This user has been deleted."})
                                      : $t({defaultMessage: "This user has been deactivated."})}
                            </span>
                        </Match>
                        <Match when={!user().is_bot}>
                            <span class="user-profile-last-seen">
                                {user_last_seen_time_status(state, user().user_id, props.now)}
                            </span>
                        </Match>
                    </Switch>
                </div>
                <Show when={status_text() !== undefined || has_status_emoji()}>
                    <div class="user-profile-status">
                        <UserStatusEmoji user_id={user().user_id} />
                        <span>{status_text()}</span>
                    </div>
                </Show>
            </div>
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
    const {now} = create_clock(CLOCK_INTERVAL_MS);
    const can_manage = createMemo(() => can_manage_profile(state, user()));
    let columns_element: HTMLDivElement | undefined;
    let main_element: HTMLDivElement | undefined;
    const [selected, set_selected] = createSignal<ProfileTab>(
        // Untracked: what the profile opens with.
        untrack(() => props.initial_tab),
    );
    // The form goes away if the current user loses the permission, such
    // as when an administrator is demoted.
    const managing = (): boolean => can_manage() && selected() === "manage";
    const manage_label = createUniqueId();
    function show(tab: ProfileTab): void {
        set_selected(tab);
        flush();
        if (main_element !== undefined) {
            main_element.scrollTop = 0;
        }
        // The keyboard goes on in the form, and from there back to the
        // button that opened it.
        (tab === "manage"
            ? main_element?.querySelector<HTMLElement>("input:not([readonly], [disabled])")
            : columns_element?.querySelector<HTMLElement>(".user-profile-action[aria-pressed]")
        )?.focus();
    }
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
    return (
        <div
            ref={(element) => {
                columns_element = element;
            }}
            class="user-profile-columns"
        >
            <div class="user-profile-person">
                <ProfileHeader user={user()} now={now()} />
                <ProfileButtons
                    user={user()}
                    can_manage={can_manage()}
                    managing={managing()}
                    on_manage={() => {
                        show(managing() ? "profile" : "manage");
                    }}
                    on_close={props.on_close}
                />
                <ProfileKeyFacts user={user()} now={now()} />
            </div>
            <div
                ref={(element) => {
                    main_element = element;
                }}
                class="user-profile-main gray-ground"
                data-tab={managing() ? "manage" : "profile"}
            >
                <Show
                    when={managing()}
                    fallback={
                        <>
                            <ProfileAbout user={user()} />
                            <ProfileDetails user={user()} />
                            <UserChannelsSection user={user()} on_close={props.on_close} />
                            <UserGroupsSection user={user()} />
                        </>
                    }
                >
                    <section class="user-profile-manage-section" aria-labelledby={manage_label}>
                        <h3 id={manage_label} class="user-profile-section-heading">
                            {manage_tab_label(state, user())}
                        </h3>
                        <UserProfileManage
                            user={user()}
                            on_cancel={() => {
                                show("profile");
                            }}
                        />
                    </section>
                </Show>
            </div>
        </div>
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
    return (
        <OverlayModal
            class={["user-profile", {"user-profile-not-found": user() === undefined}]}
            labelled_by={title_id}
            on_open={(element) => {
                (
                    element.querySelector<HTMLElement>(
                        ":scope .user-profile-buttons .action-button",
                    ) ?? element.querySelector<HTMLElement>(".user-profile-close")
                )?.focus();
            }}
            on_close={props.on_close}
        >
            <div class="user-profile-sheet">
                <IconButton
                    class="user-profile-close"
                    label={$t({defaultMessage: "Close"})}
                    icon={CloseIcon}
                    size="large"
                    onClick={() => {
                        props.on_close();
                    }}
                />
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
                                <Button
                                    variant="secondary"
                                    onClick={() => {
                                        props.on_close();
                                    }}
                                >
                                    {$t({defaultMessage: "Close"})}
                                </Button>
                            </div>
                        </div>
                    }
                >
                    {(shown_user) => (
                        <>
                            <h2 id={title_id} class="visually-hidden">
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
        </OverlayModal>
    );
}

// Shows the profile while the location is a #user URL, or when
// show_user_profile opened it over another overlay. It is always
// mounted, to remember the view behind the profile.
export function UserProfileOverlay(): JSX.Element {
    const hash = create_location_hash();
    const route_user_id = createMemo(() => parse_user_profile_hash(hash())?.user_id);
    const view_hash = createMemo<string>((previous = view_hash_behind_overlay()) =>
        parse_user_profile_hash(hash()) === undefined && !opens_profile_as_modal(hash())
            ? hash()
            : previous,
    );
    // A modal profile closes when its overlay does.
    createEffect(
        () => !opens_profile_as_modal(hash()),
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
                        window.location.hash = view_hash();
                    }}
                />
            )}
        </Show>
    );
}
