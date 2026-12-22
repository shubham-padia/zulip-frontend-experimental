// The organization's users: active, imported, deactivated and
// invited, as zulip/zulip's web/src/settings_users.ts,
// settings_invites.ts and their user_list_admin.hbs templates
// (Apache-2.0). The tab is in the hash, as "#organization/users/
// deactivated".

import "./people_table.css";
import "./users.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createEffect, createMemo, createSignal} from "solid-js";

import {group_setting_value_schema} from "../../api/register.ts";
import {$t, intl} from "../../i18n.ts";
import {
    CheckIcon,
    SendIcon,
    TrashIcon,
    UserCogIcon,
    UserPlusIcon,
    UserXIcon,
} from "../../icons.tsx";
import {can_invite_users} from "../../invite/invite_form.ts";
import {open_invite_dialog} from "../../invite/invite_state.ts";
import {create_location_hash} from "../../routing/narrow_route.ts";
import {use_app} from "../../state/app_context.ts";
import {
    is_only_owner,
    is_organization_admin,
    is_organization_owner,
} from "../../state/permissions.ts";
import type {User} from "../../state/types.ts";
import {is_user_in_setting_group} from "../../state/user_groups.ts";
import {ROLE_OWNER, role_name, role_values} from "../../user_roles.ts";
import type {Invite} from "../api/users.ts";
import {get_invites, resend_invite, revoke_invite} from "../api/users.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsTabSwitcher} from "../controls/settings_tab_switcher.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsFilterInput,
    SettingsSelect,
    error_message,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {section_tab_of_hash} from "../settings_sections.ts";
import {SettingsTable} from "../settings_table.tsx";

import {EditUserDialog} from "./edit_user_dialog.tsx";
import type {SortState} from "./people_data.ts";
import {
    compare_emails,
    compare_strings,
    format_last_active,
    last_active_timestamp,
    next_sort,
    read_user_details,
    sorted_by,
    user_matches_text,
} from "./people_data.ts";
import {DeactivateUserDialog, ReactivateUserDialog} from "./user_dialogs.tsx";

type UsersTab = "active" | "imported" | "deactivated" | "invitations";

const users_tab_keys: readonly UsersTab[] = ["active", "imported", "deactivated", "invitations"];

function users_tab_of_hash(hash: string): UsersTab {
    const key = section_tab_of_hash(hash);
    return users_tab_keys.find((tab) => tab === key) ?? "active";
}

type UserDialog = {kind: "edit" | "deactivate" | "reactivate"; user_id: number};

function sort_direction(
    sort: SortState<string>,
    key: string,
): "ascending" | "descending" | undefined {
    return sort.key === key ? sort.direction : undefined;
}

function UserList(props: {
    kind: "active" | "imported" | "deactivated";
    on_dialog: (dialog: UserDialog) => void;
}): JSX.Element {
    const {state} = use_app();
    const is_admin = createMemo(() => is_organization_admin(state));
    const is_owner = createMemo(() => is_organization_owner(state));
    const details = createMemo(() => read_user_details(state.settings_data));
    const [role_filter, set_role_filter] = createSignal("");
    const [text, set_text] = createSignal("");
    const [sort, set_sort] = createSignal<SortState<string>>({
        key: "full_name",
        direction: "ascending",
    });
    const now = new Date();

    const users = createMemo(() =>
        Object.values(state.users).filter((user) => {
            if (user.is_bot) {
                return false;
            }
            if (props.kind === "deactivated") {
                return !user.is_active;
            }
            const is_stub = details().get(user.user_id)?.is_imported_stub ?? false;
            return user.is_active && is_stub === (props.kind === "imported");
        }),
    );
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
    const last_active = (user: User): number | undefined =>
        last_active_timestamp(state, user.user_id, details().get(user.user_id));
    const compare = (key: string): ((a: User, b: User) => number) => {
        switch (key) {
            case "email":
                return compare_emails;
            case "role":
                return (a, b) => a.role - b.role;
            case "last_active":
                return (a, b) => (last_active(b) ?? 0) - (last_active(a) ?? 0);
            default:
                return (a, b) =>
                    compare_strings(a.full_name.toLowerCase(), b.full_name.toLowerCase());
        }
    };
    const rows = createMemo(() => {
        const role = role_filter();
        const filtered = users().filter(
            (user) =>
                (role === "" || user.role === Number(role)) && user_matches_text(user, text()),
        );
        return sorted_by(filtered, compare(sort().key), sort().direction);
    });
    const column = (
        label: string,
        key: string,
    ): {
        label: string;
        sort: {sorted: "ascending" | "descending" | undefined; on_sort: () => void};
    } => ({
        label,
        sort: {
            sorted: sort_direction(sort(), key),
            on_sort() {
                set_sort((current) => next_sort(current, key));
            },
        },
    });
    const columns = createMemo(() => [
        {...column($t({defaultMessage: "Name"}), "full_name"), class: "people-name-column"},
        {...column($t({defaultMessage: "Email"}), "email"), class: "settings-email-column"},
        column($t({defaultMessage: "Role"}), "role"),
        ...(props.kind === "active"
            ? [
                  {
                      ...column($t({defaultMessage: "Last active"}), "last_active"),
                      class: "people-last-active-column",
                  },
              ]
            : []),
        ...(is_admin()
            ? [{label: $t({defaultMessage: "Actions"}), class: "settings-actions-column"}]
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

    return (
        <div class="users-list">
            <SettingsListHeader title={title()}>
                <SettingsSelect
                    label={$t({defaultMessage: "Filter by role"})}
                    value={role_filter()}
                    options={role_options()}
                    on_change={set_role_filter}
                />
                <SettingsFilterInput value={text()} on_input={set_text} />
            </SettingsListHeader>
            <SettingsTable
                label={title()}
                columns={columns()}
                has_rows={rows().length > 0}
                empty_message={
                    users().length === 0 && props.kind === "deactivated"
                        ? $t({defaultMessage: "There are no deactivated users."})
                        : $t({defaultMessage: "No users match your filters."})
                }
            >
                <For each={rows()}>
                    {(user) => (
                        <tr class="settings-table-row">
                            <td class="settings-table-cell people-name-column">
                                <SettingsUserPill user_id={user.user_id} />
                            </td>
                            <td class="settings-table-cell settings-email-column">
                                <Show
                                    when={user.delivery_email}
                                    fallback={
                                        <span class="people-hidden-email">
                                            {$t({defaultMessage: "(hidden)"})}
                                        </span>
                                    }
                                >
                                    {(email) => <>{email()}</>}
                                </Show>
                            </td>
                            <td class="settings-table-cell">{role_name(user.role)}</td>
                            <Show when={props.kind === "active"}>
                                <td class="settings-table-cell people-last-active-column">
                                    {format_last_active(last_active(user), now)}
                                </td>
                            </Show>
                            <Show when={is_admin()}>
                                <td class="settings-table-cell settings-actions-column">
                                    <span class="settings-row-actions">
                                        <SettingsIconButton
                                            icon={UserCogIcon}
                                            label={$t({defaultMessage: "Manage user"})}
                                            on_click={() => {
                                                if (user.user_id === state.current_user_id) {
                                                    window.location.hash = "#settings/profile";
                                                    return;
                                                }
                                                props.on_dialog({
                                                    kind: "edit",
                                                    user_id: user.user_id,
                                                });
                                            }}
                                        />
                                        <Show
                                            when={user.is_active}
                                            fallback={
                                                <SettingsIconButton
                                                    icon={UserPlusIcon}
                                                    intent="success"
                                                    label={$t({defaultMessage: "Reactivate"})}
                                                    on_click={() => {
                                                        props.on_dialog({
                                                            kind: "reactivate",
                                                            user_id: user.user_id,
                                                        });
                                                    }}
                                                />
                                            }
                                        >
                                            <SettingsIconButton
                                                icon={UserXIcon}
                                                intent="danger"
                                                label={$t({defaultMessage: "Deactivate"})}
                                                tooltip={
                                                    cannot_deactivate(user)
                                                        ? $t({
                                                              defaultMessage:
                                                                  "This user cannot be deactivated.",
                                                          })
                                                        : undefined
                                                }
                                                disabled={cannot_deactivate(user)}
                                                on_click={() => {
                                                    props.on_dialog({
                                                        kind: "deactivate",
                                                        user_id: user.user_id,
                                                    });
                                                }}
                                            />
                                        </Show>
                                    </span>
                                </td>
                            </Show>
                        </tr>
                    )}
                </For>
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
    const [sort, set_sort] = createSignal<SortState<string>>({
        key: "invitee",
        direction: "ascending",
    });
    const [dialog, set_dialog] = createSignal<InviteDialog | undefined>(undefined);
    // Invitations whose email was just sent again, which show a check
    // for a few seconds.
    const [resent, set_resent] = createSignal<ReadonlySet<number>>(new Set());

    const load = async (): Promise<void> => {
        try {
            set_invites(await get_invites(account));
            set_failure(undefined);
        } catch (error) {
            set_failure(error_message(error));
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
    const compare = (key: string): ((a: Invite, b: Invite) => number) => {
        switch (key) {
            case "referrer":
                return (a, b) => compare_strings(referrer(a), referrer(b));
            case "invited":
                return (a, b) => a.invited - b.invited;
            case "expiry_date":
                return (a, b) => (a.expiry_date ?? Infinity) - (b.expiry_date ?? Infinity);
            case "invited_as":
                return (a, b) => a.invited_as - b.invited_as;
            default:
                return (a, b) => compare_strings(invitee(a), invitee(b));
        }
    };
    const all = (): Invite[] => invites() ?? [];
    const rows = createMemo(() => {
        const query = text().trim().toLowerCase();
        const filtered = all().filter(
            (invite) =>
                invitee(invite).toLowerCase().includes(query) ||
                referrer(invite).toLowerCase().includes(query),
        );
        return sorted_by(filtered, compare(sort().key), sort().direction);
    });
    const column = (
        label: string,
        key: string,
        column_class = "",
    ): {
        label: string;
        class: string;
        sort: {sorted: "ascending" | "descending" | undefined; on_sort: () => void};
    } => ({
        label,
        class: column_class,
        sort: {
            sorted: sort_direction(sort(), key),
            on_sort() {
                set_sort((current) => next_sort(current, key));
            },
        },
    });
    const columns = createMemo(() => [
        column($t({defaultMessage: "Invitee"}), "invitee"),
        ...(is_admin()
            ? [column($t({defaultMessage: "Invited by"}), "referrer", "invites-invited-by-column")]
            : []),
        column($t({defaultMessage: "Invited at"}), "invited", "invites-invited-at-column"),
        column($t({defaultMessage: "Expires at"}), "expiry_date"),
        column($t({defaultMessage: "Invited as"}), "invited_as"),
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
            <Show when={can_invite_users(state)}>
                <SettingsButton
                    variant="quiet"
                    class="users-invite-button"
                    on_click={open_invite_dialog}
                >
                    {$t({defaultMessage: "Invite users to organization"})}
                </SettingsButton>
            </Show>
            <SettingsListHeader title={$t({defaultMessage: "Invitations"})}>
                <SettingsFilterInput value={text()} on_input={set_text} />
            </SettingsListHeader>
            <Show when={failure()}>
                {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
            </Show>
            <SettingsTable
                label={$t({defaultMessage: "Invitations"})}
                columns={columns()}
                has_rows={invites() === undefined || rows().length > 0}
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
                                            class="org-list-help-link"
                                            href={link().is_multiuse ? link().link_url : undefined}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            {$t({defaultMessage: "Invite link"})}
                                        </a>
                                    )}
                                </Show>
                            </td>
                            <Show when={is_admin()}>
                                <td class="settings-table-cell people-name-column invites-invited-by-column">
                                    <SettingsUserPill user_id={invite.invited_by_user_id} />
                                </td>
                            </Show>
                            <td class="settings-table-cell settings-table-cell-wrap invites-date-cell invites-invited-at-column">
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
                                                    class="settings-icon-button settings-icon-button-success"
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
                                        ? $t(
                                              {
                                                  defaultMessage:
                                                      "Are you sure you want to revoke this invitation link created by {referred_by}?",
                                              },
                                              {referred_by: referrer(current().invite)},
                                          )
                                        : $t(
                                              {
                                                  defaultMessage:
                                                      "Are you sure you want to revoke the invitation to {email}?",
                                              },
                                              {email: invitee(current().invite)},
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
            <SettingsTabSwitcher<UsersTab>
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
                        <Match when={current().kind === "edit"}>
                            <EditUserDialog
                                user_id={current().user_id}
                                on_close={close}
                                on_change_active={() => {
                                    const user_id = current().user_id;
                                    const active = state.users[user_id]?.is_active ?? false;
                                    set_dialog({
                                        kind: active ? "deactivate" : "reactivate",
                                        user_id,
                                    });
                                }}
                            />
                        </Match>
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
