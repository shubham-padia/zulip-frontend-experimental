// The page of a phone's You tab, with what the personal menu has on
// wide screens, and the menus of the organization and of help, which
// have buttons in the navbar there.

import "./phone_you.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {ButtonLink} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {
    ChevronRightIcon,
    DismissIcon,
    EyeOffIcon,
    GearIcon,
    HelpIcon,
    LogOutIcon,
    MessageSquareIcon,
    SendIcon,
    SmileIcon,
    UsersIcon,
} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {current_user_role} from "../state/permissions.ts";
import {user_profile_hash} from "../user_profile/user_profile_route.ts";
import {role_name} from "../user_roles.ts";
import {UserStatusDialog, user_status_overlay} from "../user_status/user_status_dialog.tsx";

import {AppearanceControls} from "./deferred_appearance_controls.tsx";
import {PersonalAvatar, PersonalStatus, use_personal_account} from "./personal_account.tsx";

function YouLink(props: {href: string; icon: JSX.Element; label: string}): JSX.Element {
    return (
        <a class="phone-you-row" href={props.href}>
            {props.icon}
            <span class="phone-you-row-label">{props.label}</span>
            <ChevronRightIcon class="phone-you-chevron" />
        </a>
    );
}

function YouButton(props: {
    icon: JSX.Element;
    label: JSX.Element;
    // Opens a menu, which an arrow at the end shows.
    opens_menu?: boolean;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            type="button"
            class="phone-you-row"
            aria-haspopup={props.opens_menu === true ? "menu" : undefined}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.icon}
            <span class="phone-you-row-label">{props.label}</span>
            <Show when={props.opens_menu}>
                <ChevronRightIcon class="phone-you-chevron" />
            </Show>
        </button>
    );
}

function YouPage(props: {on_organization: () => void; on_help: () => void}): JSX.Element {
    const {state, actions} = use_app();
    const account = use_personal_account();
    const user = createMemo(() => state.users[state.current_user_id]);
    const status_overlay = user_status_overlay(state);
    return (
        <>
            <div class="phone-you-header">
                <PersonalAvatar class="phone-you-avatar" explains_presence />
                <div class="phone-you-header-text">
                    <div class="phone-you-name">
                        <bdi>{user()?.full_name}</bdi>
                    </div>
                    <div class="phone-you-role">{role_name(current_user_role(state))}</div>
                </div>
                <ButtonLink
                    variant="secondary"
                    class="phone-you-profile"
                    href={user_profile_hash(state.current_user_id)}
                >
                    {$t({defaultMessage: "View profile"})}
                </ButtonLink>
            </div>
            <div class="phone-you-card">
                <div class="phone-you-status">
                    <YouButton
                        icon={<SmileIcon class="phone-you-icon" />}
                        label={
                            <Show
                                when={account.has_status()}
                                fallback={$t({defaultMessage: "Set status"})}
                            >
                                <span class="visually-hidden">
                                    {$t({defaultMessage: "Edit status"})}{" "}
                                </span>
                                <PersonalStatus />
                            </Show>
                        }
                        on_click={() => {
                            status_overlay.set_open(true);
                        }}
                    />
                    <Show when={account.has_status()}>
                        <IconButton
                            class="phone-you-clear-status"
                            label={$t({defaultMessage: "Clear status"})}
                            icon={DismissIcon}
                            onClick={() => {
                                void account.clear_status();
                            }}
                        />
                    </Show>
                </div>
                <label class="phone-you-row">
                    <EyeOffIcon class="phone-you-icon" />
                    <span class="phone-you-row-label">{$t({defaultMessage: "Go invisible"})}</span>
                    <input
                        type="checkbox"
                        role="switch"
                        class="field-switch"
                        checked={account.invisible()}
                        onChange={(event) => {
                            // Until the server has saved it.
                            event.currentTarget.checked = account.invisible();
                            void account.toggle_invisible();
                        }}
                    />
                </label>
            </div>
            <div class="phone-you-card phone-you-appearance">
                <AppearanceControls in_menu={false} />
            </div>
            <div class="phone-you-card">
                <YouLink
                    href="#settings/profile"
                    icon={<GearIcon class="phone-you-icon" />}
                    label={$t({defaultMessage: "Settings"})}
                />
                <YouButton
                    icon={<UsersIcon class="phone-you-icon" />}
                    label={$t({defaultMessage: "Organization"})}
                    opens_menu
                    on_click={() => {
                        props.on_organization();
                    }}
                />
                <YouLink
                    href={account.sent_messages_hash()}
                    icon={<SendIcon class="phone-you-icon" />}
                    label={$t({defaultMessage: "Messages you sent"})}
                />
                <YouLink
                    href={account.own_messages_hash()}
                    icon={<MessageSquareIcon class="phone-you-icon" />}
                    label={$t({defaultMessage: "Messages with yourself"})}
                />
            </div>
            <div class="phone-you-card phone-you-card-halves">
                <YouButton
                    icon={<HelpIcon class="phone-you-icon" />}
                    label={$t({defaultMessage: "Help"})}
                    on_click={() => {
                        props.on_help();
                    }}
                />
                <YouButton
                    icon={<LogOutIcon class="phone-you-icon" />}
                    label={$t({defaultMessage: "Log out"})}
                    on_click={() => {
                        actions.log_out();
                    }}
                />
            </div>
        </>
    );
}

export function PhoneYou(props: {
    id: string;
    open: boolean;
    page_ref: (element: HTMLElement) => void;
    // Chose the view that already lies under the page.
    on_same_view: () => void;
    on_organization: () => void;
    on_help: () => void;
}): JSX.Element {
    return (
        <>
            <section
                ref={(element) => {
                    props.page_ref(element);
                }}
                id={props.id}
                class={["phone-you page-colors", {"phone-you-open": props.open}]}
                tabindex="-1"
                aria-label={$t({defaultMessage: "You"})}
                onClick={(event) => {
                    if (
                        event.target instanceof Element &&
                        event.target.closest("a")?.hash === window.location.hash
                    ) {
                        props.on_same_view();
                    }
                }}
            >
                <Show when={props.open}>
                    <YouPage on_organization={props.on_organization} on_help={props.on_help} />
                </Show>
            </section>
            {/* Its hotkey opens it from every screen. */}
            <UserStatusDialog />
        </>
    );
}
