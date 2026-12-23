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
import {$t, intl} from "../../i18n.ts";
import {
    CheckIcon,
    PlusIcon,
    SendIcon,
    TrashIcon,
    UserCogIcon,
    UserPlusIcon,
    UserXIcon,
} from "../../icons.tsx";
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
import type {User} from "../../state/types.ts";
import {is_user_in_setting_group} from "../../state/user_groups.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {open_user_profile} from "../../user_profile/user_profile_request.ts";
import {ROLE_OWNER, role_name, role_values} from "../../user_roles.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import type {Invite} from "../api/users.ts";
import {get_invites, resend_invite, revoke_invite} from "../api/users.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {UserEmail} from "../controls/user_email.tsx";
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
    format_last_active,
    last_active_or_joined_timestamp,
    read_user_details,
    user_matches_text,
} from "./people_data.ts";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";
import {DeactivateUserDialog, ReactivateUserDialog} from "./user_dialogs.tsx";

type UserSortKey = "full_name" | "email" | "role" | "last_active";
type InviteSortKey = "invitee" | "referrer" | "invited" | "expiry_date" | "invited_as";

type UsersTab = "active" | "imported" | "deactivated" | "invitations";

const users_tab_keys: readonly UsersTab[] = ["active", "imported", "deactivated", "invitations"];

function users_tab_of_hash(hash: string): UsersTab {
    const key = section_tab_of_hash(hash);
    return users_tab_keys.find((tab) => tab === key) ?? "active";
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
            class: "people-name-column",
        },
        {
            label: $t({defaultMessage: "Email"}),
            ...(can_sort_by_email() && {sort: sort.column("email")}),
            class: "settings-email-column",
        },
        {label: $t({defaultMessage: "Role"}), sort: sort.column("role")},
        ...(props.kind === "active"
            ? [
                  {
                      label: $t({defaultMessage: "Last active"}),
                      sort: sort.column("last_active"),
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
            <SettingsListHeader
                title={title()}
                help_url={
                    props.kind === "deactivated"
                        ? "/help/deactivate-or-reactivate-a-user"
                        : undefined
                }
            >
                <SettingsSelect
                    label={$t({defaultMessage: "Filter by role"})}
                    value={role_filter()}
                    options={role_options()}
                    on_change={set_role_filter}
                />
                <SettingsFilterInput
                    value={text()}
                    on_input={set_text}
                    label={
                        props.kind === "deactivated"
                            ? $t({defaultMessage: "Filter deactivated users"})
                            : $t({defaultMessage: "Filter users"})
                    }
                />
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
                                "settings-table-row",
                                {
                                    "users-row-changed":
                                        user().is_active === (props.kind === "deactivated"),
                                },
                            ]}
                        >
                            <td class="settings-table-cell people-name-column">
                                <SettingsUserPill user_id={user().user_id} />
                            </td>
                            <td
                                dir="ltr"
                                class="settings-table-cell settings-email-column settings-table-cell-wide-only"
                            >
                                <UserEmail delivery_email={user().delivery_email} />
                            </td>
                            <td class="settings-table-cell">{role_name(user().role)}</td>
                            <Show when={props.kind === "active"}>
                                <td class="settings-table-cell people-last-active-column">
                                    {format_last_active(last_active(user()), now)}
                                </td>
                            </Show>
                            <Show when={is_admin()}>
                                <td class="settings-table-cell settings-actions-column">
                                    <span class="settings-row-actions">
                                        <SettingsIconButton
                                            icon={UserCogIcon}
                                            label={$t({defaultMessage: "Manage user"})}
                                            on_click={() => {
                                                if (user().user_id === state.current_user_id) {
                                                    window.location.hash = "#settings/profile";
                                                    return;
                                                }
                                                open_user_profile(user().user_id, "manage");
                                            }}
                                        />
                                        <Show
                                            when={user().is_active}
                                            fallback={
                                                <SettingsIconButton
                                                    icon={UserPlusIcon}
                                                    intent="success"
                                                    label={$t({defaultMessage: "Reactivate user"})}
                                                    on_click={() => {
                                                        props.on_dialog({
                                                            kind: "reactivate",
                                                            user_id: user().user_id,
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
                                                    cannot_deactivate(user())
                                                        ? $t({
                                                              defaultMessage:
                                                                  "This user cannot be deactivated.",
                                                          })
                                                        : undefined
                                                }
                                                disabled={cannot_deactivate(user())}
                                                on_click={() => {
                                                    props.on_dialog({
                                                        kind: "deactivate",
                                                        user_id: user().user_id,
                                                    });
                                                }}
                                            />
                                        </Show>
                                    </span>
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
            <SettingsListHeader title={$t({defaultMessage: "Invitations"})}>
                <SettingsFilterInput
                    value={text()}
                    on_input={set_text}
                    label={$t({defaultMessage: "Filter invitations"})}
                />
                <Show when={can_invite_users(state)}>
                    <SettingsButton
                        variant="quiet"
                        icon={<PlusIcon class="settings-button-icon" />}
                        on_click={open_invite_dialog}
                    >
                        {$t({defaultMessage: "Invite users to organization"})}
                    </SettingsButton>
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
