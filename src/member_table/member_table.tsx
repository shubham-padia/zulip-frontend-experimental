// The users and groups in a group, or the subscribers of a channel, as
// zulip/zulip's stream_members_table.hbs and user_group_members_table.hbs
// with their list_widget.ts sorting (Apache-2.0). It starts with groups,
// then the current user, then others by name, until a column's header is
// clicked.

import "./member_table.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon, UserGroupIcon} from "../icons.tsx";
import {CardButton} from "../popovers/card_button.tsx";
import {SettingsIconButton} from "../settings/controls/settings_icon_button.tsx";
import {SettingsUserPill} from "../settings/controls/settings_user_pill.tsx";
import {UserEmail} from "../settings/controls/user_email.tsx";
import {compare_text, create_table_sort} from "../settings/sections/table_sort.ts";
import {SettingsButton} from "../settings/settings_controls.tsx";
import {SettingsTable} from "../settings/settings_table.tsx";
import {use_app} from "../state/app_context.ts";
import {plain_users} from "../state/plain_state.ts";
import type {User, UserGroup} from "../state/types.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";
import {query_matches_group_name, query_matches_person} from "../typeahead/person_suggestions.ts";
import {LazyRows} from "../views/lazy_rows.tsx";

export type Member =
    | {type: "group"; id: number; group: UserGroup}
    // The user is undefined if the current user cannot see them.
    | {type: "user"; id: number; user: User | undefined};

export function MemberTable(props: {
    // For screen readers.
    label: string;
    group_ids?: readonly number[];
    user_ids: readonly number[];
    filter: string;
    empty_message: string;
    no_match_message: string;
    remove_label: string;
    can_remove: (member: Member) => boolean;
    is_removing?: (member: Member) => boolean;
    on_remove: (member: Member) => void;
    // Whether the member was taken out of a list that is not saved
    // yet, which keeps the row to put them back.
    is_removed?: (member: Member) => boolean;
    on_restore?: (member: Member) => void;
}): JSX.Element {
    const {state} = use_app();
    const sort = create_table_sort<"default" | "name" | "email">("default");

    const name_of = (member: Member): string =>
        member.type === "group"
            ? get_display_group_name(member.group.name)
            : (member.user?.full_name ?? $t({defaultMessage: "Unknown user"}));
    const email_of = (member: Member): string =>
        member.type === "user" ? (member.user?.delivery_email ?? "") : "";
    const default_rank = (member: Member): number => {
        if (member.type === "group") {
            return 0;
        }
        if (member.id === state.current_user_id) {
            return 1;
        }
        return member.user === undefined ? 3 : 2;
    };

    const members = createMemo((): Member[] => {
        const users = plain_users(state);
        return [
            ...(props.group_ids ?? []).flatMap((id): Member[] => {
                const group = state.user_groups[id];
                return group === undefined ? [] : [{type: "group", id, group}];
            }),
            ...props.user_ids.map((id): Member => ({type: "user", id, user: users[id]})),
        ];
    });
    const matches = (member: Member, query: string): boolean => {
        if (member.type === "group") {
            return query_matches_group_name(query, member.group);
        }
        return (
            member.user !== undefined &&
            query_matches_person(query, {type: "user", user: member.user})
        );
    };
    const rows = createMemo((): Member[] => {
        const query = props.filter.trim();
        const by_name = (a: Member, b: Member): number => compare_text(name_of(a), name_of(b));
        return sort.sort(
            query === "" ? members() : members().filter((member) => matches(member, query)),
            {
                // Groups stay in the order they come in, such as from
                // the widest role to the narrowest.
                default: (a, b) =>
                    default_rank(a) - default_rank(b) || (a.type === "group" ? 0 : by_name(a, b)),
                name: by_name,
                email: (a, b) =>
                    Number(a.type === "group") - Number(b.type === "group") ||
                    compare_text(email_of(a), email_of(b)) ||
                    by_name(a, b),
            },
        );
    });

    const is_removed = (member: Member): boolean => props.is_removed?.(member) === true;

    return (
        <SettingsTable
            label={props.label}
            columns={[
                {label: $t({defaultMessage: "Name"}), sort: sort.column("name")},
                {
                    label: $t({defaultMessage: "Email"}),
                    sort: sort.column("email"),
                    class: "member-table-email",
                },
                {label: "", class: "member-table-actions-header"},
            ]}
            filter={props.filter}
            has_rows={rows().length > 0}
            empty_message={members().length === 0 ? props.empty_message : props.no_match_message}
        >
            <LazyRows as="tr" each={rows()} row_key={(member) => `${member.type}:${member.id}`}>
                {(member) => {
                    const name_id = createUniqueId();
                    return (
                        <tr
                            class={[
                                "settings-table-row member-table-row",
                                {"member-table-row-removed": is_removed(member())},
                            ]}
                            data-user-id={member().type === "user" ? member().id : undefined}
                            data-group-id={member().type === "group" ? member().id : undefined}
                        >
                            <td
                                id={name_id}
                                class="settings-table-cell settings-table-cell-wrap member-table-name"
                            >
                                <Show
                                    when={member().type === "group"}
                                    fallback={<SettingsUserPill user_id={member().id} />}
                                >
                                    <CardButton
                                        class="member-table-group"
                                        card={{kind: "user_group", group_id: member().id}}
                                    >
                                        <UserGroupIcon class="member-table-group-icon" />
                                        {name_of(member())}
                                    </CardButton>
                                </Show>
                            </td>
                            <td class="settings-table-cell settings-table-cell-muted settings-table-cell-truncate member-table-email settings-table-cell-line">
                                <Show when={member().type === "user"}>
                                    <UserEmail delivery_email={email_of(member())} />
                                </Show>
                            </td>
                            <td class="settings-table-cell settings-table-actions-cell">
                                <div class="settings-table-actions">
                                    <Show
                                        when={!is_removed(member())}
                                        fallback={
                                            <SettingsButton
                                                variant="quiet"
                                                size="compact"
                                                subject_id={name_id}
                                                on_click={() => {
                                                    props.on_restore?.(member());
                                                }}
                                            >
                                                {$t({defaultMessage: "Add"})}
                                            </SettingsButton>
                                        }
                                    >
                                        <Show when={props.can_remove(member())}>
                                            <SettingsIconButton
                                                class="member-table-remove"
                                                icon={CloseIcon}
                                                intent="danger"
                                                label={props.remove_label}
                                                subject_id={name_id}
                                                disabled={props.is_removing?.(member()) === true}
                                                on_click={() => {
                                                    props.on_remove(member());
                                                }}
                                            />
                                        </Show>
                                    </Show>
                                </div>
                            </td>
                        </tr>
                    );
                }}
            </LazyRows>
        </SettingsTable>
    );
}
