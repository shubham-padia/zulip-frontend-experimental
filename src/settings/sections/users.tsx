// The organization's users: active, imported, deactivated and
// invited, as zulip/zulip's web/src/settings_users.ts,
// settings_invites.ts and their user_list_admin.hbs templates
// (Apache-2.0). The tab is in the hash, as "#organization/users/
// deactivated".

import "./people_table.css";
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
    onSettled,
} from "solid-js";

import {error_text} from "../../api/error_text.ts";
import {group_setting_value_schema} from "../../api/register.ts";
import {HelpLink} from "../../controls/help_link.tsx";
import {relative_time_string} from "../../dates.ts";
import {$t, intl} from "../../i18n.ts";
import {CheckIcon, PlusIcon, SendIcon, TrashIcon} from "../../icons.tsx";
import {can_invite_users} from "../../invite/invite_form.ts";
import {open_invite_dialog} from "../../invite/invite_state.ts";
import {SegmentedTabs} from "../../layout/segmented_tabs.tsx";
import {create_location_hash} from "../../routing/narrow_route.ts";
import {use_app} from "../../state/app_context.ts";
import {
    is_only_owner,
    is_organization_admin,
    is_organization_owner,
} from "../../state/permissions.ts";
import {presence_status} from "../../state/presence.ts";
import type {User} from "../../state/types.ts";
import {is_user_in_setting_group} from "../../state/user_groups.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {ROLE_GUEST, ROLE_MEMBER, ROLE_OWNER, role_name, role_values} from "../../user_roles.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import type {Invite} from "../api/users.ts";
import {get_invites, resend_invite, revoke_invite} from "../api/users.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsFilterInput,
    SettingsSelect,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {section_tab_of_hash} from "../settings_sections.ts";
import {SettingsTable} from "../settings_table.tsx";

import {create_kept_listing} from "./kept_listing.ts";
import {
    compare_emails,
    last_active_or_joined_timestamp,
    read_user_details,
    user_matches_text,
} from "./people_data.ts";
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

type UserDialog = {kind: "deactivate" | "reactivate"; user_id: number};

function UserList(props: {
    kind: "active" | "imported" | "deactivated";
    on_dialog: (dialog: UserDialog) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const is_admin = createMemo(() => is_organization_admin(state));
    const is_owner = createMemo(() => is_organization_owner(state));
    const details = createMemo(() => read_user_details(state.settings_data));
    const [role_filter, set_role_filter] = createSignal("");
    const [text, set_text] = createSignal("");
    const sort = create_table_sort<UserSortKey>("full_name");
    const now = new Date();

    const users = createMemo(() =>
        Object.values(state.users).filter((user) => {
            if (user.is_bot) {
                return false;
            }
            if (props.kind === "deactivated") {
                return !user.is_active && !user.is_deleted;
            }
            const is_stub = details().get(user.user_id)?.is_imported_stub ?? false;
            return user.is_active && is_stub === (props.kind === "imported");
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
    const is_active_now = (user: User): boolean =>
        presence_status(state, user.user_id) === "active";
    const last_active_text = (user: User): string => {
        if (is_active_now(user)) {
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
    const rows = createMemo(() => {
        const role = role_filter();
        const filtered = listed_users().filter(
            (user) =>
                (role === "" || user.role === Number(role)) && user_matches_text(user, text()),
        );
        return sort.sort(filtered, compare);
    });
    // Whether the emails of deactivated users are visible depends on
    // their settings, not only on the current user's role.
    const can_sort_by_email = createMemo(
        () => props.kind !== "deactivated" || users().some((user) => user.delivery_email !== null),
    );
    const columns = createMemo(() => [
        {
            label: $t({defaultMessage: "Name"}),
            sort: sort.column("full_name"),
            second_sort: can_sort_by_email()
                ? {label: $t({defaultMessage: "Email"}), sort: sort.column("email")}
                : undefined,
            class: "user-name-column",
        },
        {
            label: $t({defaultMessage: "Role"}),
            sort: sort.column("role"),
            class: "user-role-column",
        },
        ...(props.kind === "active"
            ? [
                  {
                      label: $t({defaultMessage: "Last active"}),
                      sort: sort.column("last_active"),
                      class: "user-last-active-column",
                  },
              ]
            : []),
        ...(is_admin()
            ? [
                  {
                      label: <span class="visually-hidden">{$t({defaultMessage: "Actions"})}</span>,
                      class: "settings-actions-column",
                  },
              ]
            : []),
    ]);
    // An owner may be deactivated only by another owner, and not when
    // they are the only one.
    const cannot_deactivate = (user: User): boolean =>
        user.role === ROLE_OWNER && (!is_owner() || is_only_owner(state, state.current_user_id));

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
                    on_change={set_role_filter}
                />
                <Show when={props.kind === "active" && can_invite_users(state)}>
                    <InviteButton />
                </Show>
            </SettingsListHeader>
            <SettingsTable
                label={title()}
                columns={columns()}
                filter={`${role_filter()}:${text()}`}
                has_rows={rows().length > 0}
                empty_message={empty_message()}
            >
                <LazyRows as="tr" each={rows()} row_key={(user) => user.user_id}>
                    {(user) => (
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
                            <td class="settings-table-cell user-name-column">
                                <SettingsUserPill user_id={user().user_id} />
                                <div dir="ltr" class="user-row-email">
                                    {user().delivery_email ?? $t({defaultMessage: "Email hidden"})}
                                </div>
                            </td>
                            <td class="settings-table-cell user-role-column">
                                <span
                                    class={[
                                        "user-role",
                                        {
                                            "user-role-prominent": user().role < ROLE_MEMBER,
                                            "user-role-guest": user().role === ROLE_GUEST,
                                        },
                                    ]}
                                >
                                    {role_name(user().role)}
                                </span>
                            </td>
                            <Show when={props.kind === "active"}>
                                <td class="settings-table-cell user-last-active-column">
                                    <span
                                        class={{
                                            "user-active-now": is_active_now(user()),
                                        }}
                                    >
                                        {last_active_text(user())}
                                    </span>
                                </td>
                            </Show>
                            <Show when={is_admin()}>
                                <td class="settings-table-cell settings-actions-column">
                                    <UserRowMenu
                                        user={user()}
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
                    )}
                </LazyRows>
            </SettingsTable>
        </div>
    );
}

function format_invite_time(timestamp: number): string {
    return intl.formatDate(new Date(timestamp * 1000), {dateStyle: "medium", timeStyle: "short"});
}

type InviteDialog = {kind: "revoke" | "resend"; invite: Invite};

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

    const can_invite = createMemo(() => {
        const group = read_setting(
            state.settings_data,
            "realm_can_invite_users_group",
            group_setting_value_schema,
        );
        return group === undefined || is_user_in_setting_group(group, state.current_user_id, state);
    });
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
        {label: $t({defaultMessage: "Invitee"}), sort: sort.column("invitee")},
        ...(is_admin()
            ? [
                  {
                      label: $t({defaultMessage: "Invited by"}),
                      sort: sort.column("referrer"),
                      class: "invites-invited-by-column",
                  },
              ]
            : []),
        {
            label: $t({defaultMessage: "Invited at"}),
            sort: sort.column("invited"),
            class: "invites-invited-at-column",
        },
        {label: $t({defaultMessage: "Expires at"}), sort: sort.column("expiry_date")},
        {label: $t({defaultMessage: "Invited as"}), sort: sort.column("invited_as")},
        {label: $t({defaultMessage: "Actions"}), class: "settings-actions-column"},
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
                    filter={text()}
                    is_loading={invites() === undefined}
                    has_rows={rows().length > 0}
                    empty_message={
                        all().length === 0
                            ? $t({defaultMessage: "There are no invitations."})
                            : $t({defaultMessage: "No invitations match your current filter."})
                    }
                >
                    <For each={rows()}>
                        {(invite) => (
                            <tr class="settings-table-row">
                                <td class="settings-table-cell settings-table-cell-wrap">
                                    <Show
                                        when={invite.is_multiuse ? invite : undefined}
                                        fallback={invitee(invite)}
                                    >
                                        {(link) => (
                                            <a
                                                class="text-link"
                                                href={
                                                    link().is_multiuse ? link().link_url : undefined
                                                }
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {$t({defaultMessage: "Invite link"})}
                                            </a>
                                        )}
                                    </Show>
                                </td>
                                <Show when={is_admin()}>
                                    <td class="settings-table-cell people-name-column invites-invited-by-column settings-table-cell-wide-only">
                                        <SettingsUserPill user_id={invite.invited_by_user_id} />
                                    </td>
                                </Show>
                                <td class="settings-table-cell settings-table-cell-wrap invites-date-cell invites-invited-at-column settings-table-cell-wide-only">
                                    {format_invite_time(invite.invited)}
                                </td>
                                <td class="settings-table-cell settings-table-cell-wrap invites-date-cell">
                                    <Show
                                        when={invite.expiry_date}
                                        fallback={$t({defaultMessage: "Never expires"})}
                                    >
                                        {(expiry) => <>{format_invite_time(expiry())}</>}
                                    </Show>
                                </td>
                                <td class="settings-table-cell">{role_name(invite.invited_as)}</td>
                                <td class="settings-table-cell settings-actions-column">
                                    <span class="settings-row-actions">
                                        <SettingsIconButton
                                            icon={TrashIcon}
                                            intent="danger"
                                            label={$t({defaultMessage: "Revoke"})}
                                            disabled={buttons_disabled(invite)}
                                            on_click={() => {
                                                set_dialog({kind: "revoke", invite});
                                            }}
                                        />
                                        <Show when={!invite.is_multiuse}>
                                            <Show
                                                when={!resent().has(invite.id)}
                                                fallback={
                                                    <span
                                                        class="settings-icon-button"
                                                        role="img"
                                                        aria-label={$t({defaultMessage: "Sent"})}
                                                    >
                                                        <CheckIcon class="settings-icon-button-icon" />
                                                    </span>
                                                }
                                            >
                                                <SettingsIconButton
                                                    icon={SendIcon}
                                                    label={$t({defaultMessage: "Resend"})}
                                                    disabled={buttons_disabled(invite)}
                                                    on_click={() => {
                                                        set_dialog({kind: "resend", invite});
                                                    }}
                                                />
                                            </Show>
                                        </Show>
                                    </span>
                                </td>
                            </tr>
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
    const has_imported = createMemo(() => {
        const details = read_user_details(state.settings_data);
        return Object.values(state.users).some(
            (user) =>
                user.is_active &&
                !user.is_bot &&
                (details.get(user.user_id)?.is_imported_stub ?? false),
        );
    });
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
            <SegmentedTabs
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
