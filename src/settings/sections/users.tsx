// The organization's users: active, imported, deactivated and
// invited, as zulip/zulip's web/src/settings_users.ts,
// settings_invites.ts and their user_list_admin.hbs templates
// (Apache-2.0). The tab is in the hash, as "#organization/users/
// deactivated".

import "./users.css";
import "../../controls/text_link.css";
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

import {error_text} from "../../api/error_text.ts";
import {HelpLink} from "../../controls/help_link.tsx";
import {absolute_time, relative_time_string} from "../../dates.ts";
import {$t} from "../../i18n.ts";
import {
    CheckIcon,
    ChevronDownIcon,
    LinkIcon,
    MailIcon,
    PlusIcon,
    SendIcon,
    TrashIcon,
} from "../../icons.tsx";
import {can_invite_users, can_invite_users_by_email} from "../../invite/invite_form.ts";
import {open_invite_dialog} from "../../invite/invite_state.ts";
import {Tabs} from "../../layout/tabs.tsx";
import {ChoiceMenuButton} from "../../popovers/choice_menu_button.tsx";
import {PopoverMenuItem} from "../../popovers/popover.tsx";
import {create_location_hash} from "../../routing/narrow_route.ts";
import {use_app} from "../../state/app_context.ts";
import {
    assignable_roles,
    can_change_role,
    is_only_owner,
    is_organization_admin,
    is_organization_owner,
} from "../../state/permissions.ts";
import {plain_users} from "../../state/plain_state.ts";
import {presence_status} from "../../state/presence.ts";
import type {User} from "../../state/types.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {ROLE_OWNER, role_name, role_values} from "../../user_roles.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import type {Invite} from "../api/users.ts";
import {get_invites, resend_invite, revoke_invite} from "../api/users.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsSortButton} from "../controls/settings_sort_button.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {RichRowCell, RichRowPicture, RichRowSign, RowMenuButton} from "../rich_rows.tsx";
import {SaveStatusIndicator, create_save_status, error_message} from "../save_status.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsFilterInput,
    SettingsSelect,
} from "../settings_controls.tsx";
import {section_tab_of_hash} from "../settings_sections.ts";
import {SettingsTable} from "../settings_table.tsx";

import {create_kept_listing} from "./kept_listing.ts";
import {compare_emails, last_active_or_joined_timestamp, user_matches_text} from "./people_data.ts";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";
import {DeactivateUserDialog, ReactivateUserDialog} from "./user_dialogs.tsx";
import {UserRowMenu} from "./user_row_menu.tsx";

type UserSortKey = "full_name" | "email" | "role" | "last_active";
type InviteSortKey = "invitee" | "referrer" | "invited" | "expiry_date" | "invited_as";

type UsersTab = "active" | "imported" | "deactivated" | "invitations";

const users_tab_keys: readonly UsersTab[] = ["active", "imported", "deactivated", "invitations"];

function users_tab_of_hash(hash: string): UsersTab {
    const key = section_tab_of_hash(hash);
    return users_tab_keys.find((tab) => tab === key) ?? "active";
}

// A click anywhere in a row opens the user's card, like one on the
// name, unless it is on a button or ends a selection of text.
function open_card_of_row(event: MouseEvent & {currentTarget: HTMLElement}): void {
    if (
        (event.target instanceof Element &&
            event.target.closest("button, .popover-menu") !== null) ||
        window.getSelection()?.isCollapsed === false
    ) {
        return;
    }
    event.currentTarget.querySelector<HTMLElement>(".settings-user-pill")?.click();
}

function InviteButton(): JSX.Element {
    return (
        <SettingsButton
            variant="brand"
            icon={<PlusIcon class="settings-button-icon" />}
            on_click={open_invite_dialog}
        >
            {$t({defaultMessage: "Invite"})}
        </SettingsButton>
    );
}

// The role at the end of a row, which administrators change there. On a
// phone it is part of the line below the name, too small to press; the
// row's menu leads to it.
function UserRole(props: {
    user: User;
    // The id of the user's name in the row.
    name_id: string;
    on_change: (role: number) => void;
}): JSX.Element {
    const {state} = use_app();
    const id = createUniqueId();
    const can_change = createMemo(() => props.user.is_active && can_change_role(state, props.user));
    return (
        <>
            <span class={["user-role", {"user-role-with-button": can_change()}]}>
                {role_name(props.user.role)}
            </span>
            <Show when={can_change()}>
                <ChoiceMenuButton
                    id={id}
                    class="user-role-button"
                    aria-label={$t(
                        {defaultMessage: "Role: {role}"},
                        {role: role_name(props.user.role)},
                    )}
                    aria-labelledby={`${id} ${props.name_id}`}
                    menu_label={$t({defaultMessage: "Role"})}
                    placement="bottom-end"
                    choices={assignable_roles(state, props.user.role).map((role) => ({
                        value: role,
                        label: role_name(role),
                    }))}
                    current={props.user.role}
                    on_choose={props.on_change}
                >
                    {role_name(props.user.role)}
                    <ChevronDownIcon class="user-role-button-icon" />
                </ChoiceMenuButton>
            </Show>
        </>
    );
}

type UserDialog = {kind: "deactivate" | "reactivate"; user_id: number};

function UserList(props: {
    kind: "active" | "imported" | "deactivated";
    on_dialog: (dialog: UserDialog) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const is_admin = createMemo(() => is_organization_admin(state));
    const is_owner = createMemo(() => is_organization_owner(state));
    const [role_filter, set_role_filter] = createSignal("");
    const [text, set_text] = createSignal("");
    const sort = create_table_sort<UserSortKey>("full_name");
    const now = new Date();

    const users = createMemo(() =>
        Object.values(plain_users(state)).filter((user) => {
            if (user.is_bot) {
                return false;
            }
            if (props.kind === "deactivated") {
                return !user.is_active && !user.is_deleted;
            }
            return user.is_active && user.is_imported_stub === (props.kind === "imported");
        }),
    );
    const listed_users = create_kept_listing({
        listed: users,
        active: () => props.kind !== "deactivated",
        table: () => props.kind,
    });
    const role_options = createMemo(() => {
        const all = users();
        return [
            {
                value: "",
                label: $t({defaultMessage: "All roles ({count})"}, {count: all.length}),
            },
            // As the web app, highest first here only.
            ...role_values.toReversed().map((role) => ({
                value: String(role),
                label: $t(
                    {defaultMessage: "{role} ({count})"},
                    {
                        role: role_name(role),
                        count: all.filter((user) => user.role === role).length,
                    },
                ),
            })),
        ];
    });
    onSettled(() => {
        if (props.kind === "active") {
            void (async () => {
                try {
                    await actions.load_all_presences();
                } catch {
                    // The dates that are missing stay out.
                }
            })();
        }
    });
    const last_active = (user: User): number | undefined =>
        last_active_or_joined_timestamp(state, user.user_id);
    const last_active_text = (user: User): string => {
        if (presence_status(state, user.user_id) === "active") {
            return $t({defaultMessage: "Active now"});
        }
        const timestamp = last_active(user);
        return timestamp === undefined ? "" : relative_time_string(timestamp, now);
    };
    const compare: Record<UserSortKey, (a: User, b: User) => number> = {
        full_name: (a, b) => compare_text(a.full_name, b.full_name),
        email: compare_emails,
        role: (a, b) => compare_numbers(a.role, b.role),
        last_active: (a, b) => compare_numbers(last_active(a) ?? 0, last_active(b) ?? 0),
    };
    // Those whose role changed here stay listed under another filter,
    // so that the change can be seen and taken back.
    const [changed_ids, set_changed_ids] = createSignal<ReadonlySet<number>>(new Set());
    const [last_changed_id, set_last_changed_id] = createSignal<number | undefined>(undefined);
    const rows = createMemo(() => {
        const role = role_filter();
        const filtered = listed_users().filter(
            (user) =>
                (role === "" || user.role === Number(role) || changed_ids().has(user.user_id)) &&
                user_matches_text(user, text()),
        );
        return sort.sort(filtered, compare);
    });
    // Sorted by role, the row moves with its new role, and the focus
    // with it.
    createEffect(
        () => {
            const user_id = last_changed_id();
            return user_id === undefined ? undefined : state.users[user_id]?.role;
        },
        () => {
            document.activeElement?.closest(".user-row")?.scrollIntoView({block: "nearest"});
        },
        {defer: true},
    );
    // Whether the emails of deactivated users are visible depends on
    // their settings, not only on the current user's role.
    const can_sort_by_email = createMemo(
        () => props.kind !== "deactivated" || users().some((user) => user.delivery_email !== null),
    );
    const columns = createMemo(() => [
        {
            label: $t({defaultMessage: "Name"}),
            sort: sort.column("full_name"),
            other_sorts: can_sort_by_email()
                ? [{label: $t({defaultMessage: "Email"}), sort: sort.column("email")}]
                : [],
        },
        ...(props.kind === "active"
            ? [
                  {
                      label: $t({defaultMessage: "Last active"}),
                      sort: sort.column("last_active"),
                  },
              ]
            : []),
        {label: $t({defaultMessage: "Role"}), sort: sort.column("role")},
        ...(is_admin()
            ? [
                  {
                      label: $t({defaultMessage: "Actions"}),
                  },
              ]
            : []),
    ]);
    // An owner may be deactivated only by another owner, and not when
    // they are the only one.
    const cannot_deactivate = (user: User): boolean =>
        user.role === ROLE_OWNER && (!is_owner() || is_only_owner(state, state.current_user_id));

    const role_status = create_save_status();
    const [own_role, set_own_role] = createSignal<number | undefined>(undefined);
    const [role_failure, set_role_failure] = createSignal<string | undefined>(undefined);
    const keep_listed = (user_id: number): void => {
        set_changed_ids((ids) => new Set([...ids, user_id]));
        set_last_changed_id(user_id);
    };
    const save_role = async (user: User, role: number): Promise<void> => {
        set_role_failure(undefined);
        keep_listed(user.user_id);
        try {
            await actions.update_user(user.user_id, {role});
            role_status.show_saved();
        } catch (error) {
            set_role_failure(
                $t(
                    {defaultMessage: "Could not change the role of {name}: {error}"},
                    {name: user.full_name, error: error_message(error)},
                ),
            );
        }
    };
    function change_role(user: User, role: number): void {
        // It may take the right to change it back.
        if (user.user_id === state.current_user_id) {
            set_own_role(role);
        } else {
            void save_role(user, role);
        }
    }

    const title = (): string => {
        switch (props.kind) {
            case "imported":
                return $t({defaultMessage: "Imported users"});
            case "deactivated":
                return $t({defaultMessage: "Deactivated users"});
            default:
                return $t({defaultMessage: "Users"});
        }
    };

    const empty_message = (): string => {
        if (props.kind !== "deactivated") {
            return $t({defaultMessage: "No users match your filters."});
        }
        return users().length === 0
            ? $t({defaultMessage: "There are no deactivated users."})
            : $t({defaultMessage: "No deactivated users match your filters."});
    };

    return (
        <div class="users-list">
            <SettingsListHeader title={undefined}>
                <SaveStatusIndicator status={role_status.status()} />
                <Show when={props.kind === "deactivated"}>
                    <HelpLink url="/help/deactivate-or-reactivate-a-user" />
                </Show>
                <SettingsFilterInput
                    value={text()}
                    on_input={set_text}
                    placeholder={$t({defaultMessage: "Filter users"})}
                    label={
                        props.kind === "deactivated"
                            ? $t({defaultMessage: "Filter deactivated users"})
                            : $t({defaultMessage: "Filter users"})
                    }
                />
                <SettingsSelect
                    label={$t({defaultMessage: "Filter by role"})}
                    value={role_filter()}
                    options={role_options()}
                    on_change={(role) => {
                        set_role_filter(role);
                        set_changed_ids(new Set<number>());
                    }}
                />
                <SettingsSortButton columns={columns()} />
                <Show when={props.kind === "active" && can_invite_users(state)}>
                    <InviteButton />
                </Show>
            </SettingsListHeader>
            <Show when={role_failure()}>
                {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
            </Show>
            <SettingsTable
                label={title()}
                columns={columns()}
                rich_rows
                filter={`${role_filter()}:${text()}`}
                has_rows={rows().length > 0}
                empty_message={empty_message()}
            >
                <LazyRows as="tr" each={rows()} row_key={(user) => user.user_id}>
                    {(user) => {
                        const name_id = createUniqueId();
                        return (
                            <tr
                                class={[
                                    "settings-table-row user-row",
                                    {
                                        "users-row-changed":
                                            user().is_active === (props.kind === "deactivated"),
                                    },
                                ]}
                                onClick={open_card_of_row}
                            >
                                <RichRowCell
                                    sign={
                                        <RichRowPicture
                                            user_id={user().user_id}
                                            presence={
                                                props.kind === "active"
                                                    ? presence_status(state, user().user_id)
                                                    : undefined
                                            }
                                        />
                                    }
                                    name_id={name_id}
                                    name={
                                        <SettingsUserPill
                                            user_id={user().user_id}
                                            has_picture={false}
                                        />
                                    }
                                    detail={
                                        <span dir="ltr" class="user-email">
                                            {user().delivery_email ??
                                                $t({defaultMessage: "Email hidden"})}
                                        </span>
                                    }
                                />
                                <Show when={props.kind === "active"}>
                                    <td class="settings-table-cell user-last-active-column">
                                        {last_active_text(user())}
                                    </td>
                                </Show>
                                <td class="settings-table-cell user-role-column">
                                    <UserRole
                                        user={user()}
                                        name_id={name_id}
                                        on_change={(role) => {
                                            change_role(user(), role);
                                        }}
                                    />
                                </td>
                                <Show when={is_admin()}>
                                    <td class="settings-table-cell settings-table-actions-cell">
                                        <UserRowMenu
                                            user={user()}
                                            subject_id={name_id}
                                            cannot_deactivate={cannot_deactivate(user())}
                                            on_deactivate={() => {
                                                props.on_dialog({
                                                    kind: "deactivate",
                                                    user_id: user().user_id,
                                                });
                                            }}
                                            on_reactivate={() => {
                                                props.on_dialog({
                                                    kind: "reactivate",
                                                    user_id: user().user_id,
                                                });
                                            }}
                                        />
                                    </td>
                                </Show>
                            </tr>
                        );
                    }}
                </LazyRows>
            </SettingsTable>
            <Show when={own_role()}>
                {(role) => (
                    <SettingsDialog
                        title={$t({defaultMessage: "Change your own role?"})}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        on_submit={async () => {
                            keep_listed(state.current_user_id);
                            await actions.update_user(state.current_user_id, {role: role()});
                            role_status.show_saved();
                        }}
                        on_close={() => {
                            set_own_role(undefined);
                        }}
                    >
                        <p class="settings-dialog-text">
                            {$t_jsx(
                                {
                                    defaultMessage:
                                        "Your role will be <b>{role}</b>. You may not be able to change it back yourself.",
                                },
                                {role: role_name(role()), b: bold},
                            )}
                        </p>
                    </SettingsDialog>
                )}
            </Show>
        </div>
    );
}

type InviteDialog = {kind: "revoke" | "resend"; invite: Invite};

function InviteRow(props: {
    invite: Invite;
    // Whether to tell who sent it, for those who see others' too.
    shows_referrer: boolean;
    disabled: boolean;
    was_resent: boolean;
    on_dialog: (dialog: InviteDialog) => void;
}): JSX.Element {
    const {state} = use_app();
    const name_id = createUniqueId();
    const disabled_reason = (): string | undefined =>
        props.disabled
            ? $t({defaultMessage: "Only organization owners can manage this invitation."})
            : undefined;
    const invite_time = (timestamp: number): string =>
        absolute_time(timestamp, new Date(), state.user_settings.twenty_four_hour_time);
    return (
        <tr class="settings-table-row">
            <RichRowCell
                sign={<RichRowSign icon={props.invite.is_multiuse ? LinkIcon : MailIcon} />}
                name_id={name_id}
                name={
                    props.invite.is_multiuse ? (
                        <a
                            class="text-link text-link-alone"
                            href={props.invite.link_url}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {$t({defaultMessage: "Invite link"})}
                        </a>
                    ) : (
                        props.invite.email
                    )
                }
                detail={
                    <span class="invite-detail">
                        <Show
                            when={props.shows_referrer}
                            fallback={$t(
                                {defaultMessage: "Invited {date}"},
                                {date: invite_time(props.invite.invited)},
                            )}
                        >
                            {$t_jsx(
                                {defaultMessage: "Invited by <z-user></z-user>, {date}"},
                                {
                                    date: invite_time(props.invite.invited),
                                    "z-user": () => (
                                        <SettingsUserPill
                                            user_id={props.invite.invited_by_user_id}
                                            has_picture={false}
                                        />
                                    ),
                                },
                            )}
                        </Show>
                    </span>
                }
            />
            <td class="settings-table-cell">
                {props.invite.expiry_date === null
                    ? $t({defaultMessage: "Never expires"})
                    : $t(
                          {defaultMessage: "Expires {date}"},
                          {date: invite_time(props.invite.expiry_date)},
                      )}
            </td>
            <td class="settings-table-cell invite-role-column">
                {role_name(props.invite.invited_as)}
            </td>
            <td class="settings-table-cell settings-table-actions-cell">
                <div class="settings-table-actions">
                    <Show when={props.was_resent}>
                        <span
                            class="settings-icon-button"
                            role="img"
                            aria-label={$t({defaultMessage: "Sent"})}
                        >
                            <CheckIcon class="settings-icon-button-icon" />
                        </span>
                    </Show>
                    <RowMenuButton
                        subject_id={name_id}
                        menu_label={$t({defaultMessage: "Invitation actions"})}
                    >
                        <Show when={!props.invite.is_multiuse}>
                            <PopoverMenuItem
                                icon={SendIcon}
                                label={$t({defaultMessage: "Resend"})}
                                disabled_reason={disabled_reason()}
                                on_click={() => {
                                    props.on_dialog({kind: "resend", invite: props.invite});
                                }}
                            />
                        </Show>
                        <PopoverMenuItem
                            icon={TrashIcon}
                            label={$t({defaultMessage: "Revoke"})}
                            danger
                            disabled_reason={disabled_reason()}
                            on_click={() => {
                                props.on_dialog({kind: "revoke", invite: props.invite});
                            }}
                        />
                    </RowMenuButton>
                </div>
            </td>
        </tr>
    );
}

function InvitationList(): JSX.Element {
    const {state, account} = use_app();
    const is_admin = createMemo(() => is_organization_admin(state));
    const is_owner = createMemo(() => is_organization_owner(state));
    const [invites, set_invites] = createSignal<Invite[] | undefined>(undefined);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const [text, set_text] = createSignal("");
    const sort = create_table_sort<InviteSortKey>("invitee");
    const [dialog, set_dialog] = createSignal<InviteDialog | undefined>(undefined);
    // Invitations whose email was just sent again, which show a check
    // for a few seconds.
    const [resent, set_resent] = createSignal<ReadonlySet<number>>(new Set());

    const load = async (): Promise<void> => {
        try {
            set_invites(await get_invites(account));
            set_failure(undefined);
        } catch (error) {
            set_failure(error_text(error, $t({defaultMessage: "Error listing invites"})));
        }
    };
    // Fetched again on each invites_changed event.
    const changed_count = createMemo(() => state.settings_data["invites_changed_count"]);
    createEffect(changed_count, () => {
        void load();
    });

    const can_invite = createMemo(() => can_invite_users_by_email(state));
    const invitee = (invite: Invite): string =>
        invite.is_multiuse ? $t({defaultMessage: "Invite link"}) : invite.email;
    const referrer = (invite: Invite): string =>
        state.users[invite.invited_by_user_id]?.full_name ?? "";
    const compare: Record<InviteSortKey, (a: Invite, b: Invite) => number> = {
        // Invitation links, which have no email, come first.
        invitee: (a, b) => compare_text(a.is_multiuse ? "" : a.email, b.is_multiuse ? "" : b.email),
        referrer: (a, b) => compare_text(referrer(a), referrer(b)),
        invited: (a, b) => compare_numbers(a.invited, b.invited),
        // Invitations that never expire come last.
        expiry_date: (a, b) =>
            compare_numbers(
                a.expiry_date ?? Number.MAX_SAFE_INTEGER,
                b.expiry_date ?? Number.MAX_SAFE_INTEGER,
            ),
        invited_as: (a, b) => compare_numbers(a.invited_as, b.invited_as),
    };
    const all = (): Invite[] => invites() ?? [];
    const rows = createMemo(() => {
        const query = text().trim().toLowerCase();
        const filtered = all().filter((invite) =>
            [
                invitee(invite),
                referrer(invite),
                state.users[invite.invited_by_user_id]?.email ?? "",
            ].some((text_of_row) => text_of_row.toLowerCase().includes(query)),
        );
        return sort.sort(filtered, compare);
    });
    const columns = createMemo(() => [
        {
            label: $t({defaultMessage: "Invitee"}),
            sort: sort.column("invitee"),
            // Below the invitee.
            other_sorts: [
                ...(is_admin()
                    ? [{label: $t({defaultMessage: "Invited by"}), sort: sort.column("referrer")}]
                    : []),
                {label: $t({defaultMessage: "Invited at"}), sort: sort.column("invited")},
            ],
        },
        {label: $t({defaultMessage: "Expires at"}), sort: sort.column("expiry_date")},
        {label: $t({defaultMessage: "Invited as"}), sort: sort.column("invited_as")},
        {label: $t({defaultMessage: "Actions"})},
    ]);
    // Only an owner may manage an invitation to become an owner.
    const buttons_disabled = (invite: Invite): boolean =>
        invite.invited_as === ROLE_OWNER && !is_owner();

    return (
        <div class="users-list invites-list">
            <Show when={!can_invite()}>
                <SettingsBanner variant="info">
                    {$t({
                        defaultMessage:
                            "You do not have permission to send invite emails in this organization.",
                    })}
                </SettingsBanner>
            </Show>
            <Show when={!is_admin()}>
                <SettingsBanner variant="info">
                    {$t({defaultMessage: "You can only view or manage invitations that you sent."})}
                </SettingsBanner>
            </Show>
            <SettingsListHeader title={undefined}>
                <SettingsFilterInput
                    value={text()}
                    on_input={set_text}
                    placeholder={$t({defaultMessage: "Filter invitations"})}
                />
                <SettingsSortButton columns={columns()} />
                <Show when={can_invite_users(state)}>
                    <InviteButton />
                </Show>
            </SettingsListHeader>
            <Show when={failure()}>
                {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
            </Show>
            <Show when={failure() === undefined || invites() !== undefined}>
                <SettingsTable
                    label={$t({defaultMessage: "Invitations"})}
                    columns={columns()}
                    rich_rows
                    filter={text()}
                    is_loading={invites() === undefined}
                    has_rows={rows().length > 0}
                    empty_message={
                        all().length === 0
                            ? $t({defaultMessage: "There are no invitations."})
                            : $t({defaultMessage: "No invitations match your current filter."})
                    }
                >
                    {/* Fetched anew as others change them, which must not
                        close a row's menu or take the focus from it. */}
                    <For
                        each={rows()}
                        keyed={(invite) => `${invite.is_multiuse ? "link" : "email"}:${invite.id}`}
                    >
                        {(invite) => (
                            <InviteRow
                                invite={invite()}
                                shows_referrer={is_admin()}
                                disabled={buttons_disabled(invite())}
                                was_resent={resent().has(invite().id)}
                                on_dialog={set_dialog}
                            />
                        )}
                    </For>
                </SettingsTable>
            </Show>
            <Show when={dialog()}>
                {(current) => (
                    <Switch>
                        <Match when={current().kind === "revoke"}>
                            <SettingsDialog
                                title={
                                    current().invite.is_multiuse
                                        ? $t({defaultMessage: "Revoke invitation link"})
                                        : $t(
                                              {defaultMessage: "Revoke invitation to {email}"},
                                              {email: invitee(current().invite)},
                                          )
                                }
                                submit_label={$t({defaultMessage: "Revoke"})}
                                submit_variant="danger"
                                on_submit={async () => {
                                    const invite = current().invite;
                                    await revoke_invite(account, invite);
                                    set_invites((list) =>
                                        list?.filter((other) => other !== invite),
                                    );
                                }}
                                on_close={() => {
                                    set_dialog(undefined);
                                }}
                            >
                                <p>
                                    {current().invite.is_multiuse
                                        ? $t_jsx(
                                              {
                                                  defaultMessage:
                                                      "Are you sure you want to revoke this invitation link created by <strong>{referred_by}</strong>?",
                                              },
                                              {
                                                  referred_by: referrer(current().invite),
                                                  strong: bold,
                                              },
                                          )
                                        : $t_jsx(
                                              {
                                                  defaultMessage:
                                                      "Are you sure you want to revoke the invitation to <strong>{email}</strong>?",
                                              },
                                              {email: invitee(current().invite), strong: bold},
                                          )}
                                </p>
                            </SettingsDialog>
                        </Match>
                        <Match when={current().kind === "resend"}>
                            <SettingsDialog
                                title={$t({defaultMessage: "Resend invitation?"})}
                                submit_label={$t({defaultMessage: "Resend"})}
                                on_submit={async () => {
                                    const id = current().invite.id;
                                    await resend_invite(account, id);
                                    set_resent((ids) => new Set([...ids, id]));
                                    setTimeout(() => {
                                        set_resent(
                                            (ids) =>
                                                new Set([...ids].filter((other) => other !== id)),
                                        );
                                    }, 3000);
                                }}
                                on_close={() => {
                                    set_dialog(undefined);
                                }}
                            >
                                <p>
                                    {$t(
                                        {
                                            defaultMessage:
                                                "Are you sure you want to resend the invitation to {email}?",
                                        },
                                        {email: invitee(current().invite)},
                                    )}
                                </p>
                                <p>
                                    {$t({
                                        defaultMessage:
                                            "This will not change the expiration time for this invitation.",
                                    })}
                                </p>
                            </SettingsDialog>
                        </Match>
                    </Switch>
                )}
            </Show>
        </div>
    );
}

export function UsersSection(): JSX.Element {
    const {state} = use_app();
    const hash = create_location_hash();
    const has_imported = createMemo(() =>
        Object.values(plain_users(state)).some(
            (user) => user.is_active && !user.is_bot && user.is_imported_stub,
        ),
    );
    const tab = createMemo((): UsersTab => {
        const key = users_tab_of_hash(hash());
        return key === "imported" && !has_imported() ? "active" : key;
    });
    const tabs = createMemo(() => [
        {key: "active" as const, label: $t({defaultMessage: "Users"})},
        ...(has_imported()
            ? [{key: "imported" as const, label: $t({defaultMessage: "Imported"})}]
            : []),
        {key: "deactivated" as const, label: $t({defaultMessage: "Deactivated"})},
        {key: "invitations" as const, label: $t({defaultMessage: "Invitations"})},
    ]);
    const [dialog, set_dialog] = createSignal<UserDialog | undefined>(undefined);
    const close = (): void => {
        set_dialog(undefined);
    };

    return (
        <div class="users-section">
            <Tabs
                class="settings-section-tabs"
                label={$t({defaultMessage: "Users"})}
                value={tab()}
                tabs={tabs()}
                on_change={(key) => {
                    window.location.hash = `#organization/users/${key}`;
                }}
            />
            <Switch>
                <Match when={tab() === "invitations"}>
                    <InvitationList />
                </Match>
                <Match when={tab() === "deactivated"}>
                    <UserList kind="deactivated" on_dialog={set_dialog} />
                </Match>
                <Match when={tab() === "imported"}>
                    <UserList kind="imported" on_dialog={set_dialog} />
                </Match>
                <Match when={tab() === "active"}>
                    <UserList kind="active" on_dialog={set_dialog} />
                </Match>
            </Switch>
            <Show when={dialog()}>
                {(current) => (
                    <Switch>
                        <Match when={current().kind === "deactivate"}>
                            <DeactivateUserDialog user_id={current().user_id} on_close={close} />
                        </Match>
                        <Match when={current().kind === "reactivate"}>
                            <ReactivateUserDialog user_id={current().user_id} on_close={close} />
                        </Match>
                    </Switch>
                )}
            </Show>
        </div>
    );
}
