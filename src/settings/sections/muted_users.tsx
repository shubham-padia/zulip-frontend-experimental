// The users the current user muted, as zulip/zulip's
// web/src/settings_muted_users.ts and
// templates/settings/muted_users_settings.hbs (Apache-2.0). The list
// updates live from muted_users events.

import "./personal_lists.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {format_day_of_year} from "../../dates.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import {unmute_user} from "../api/personal_lists.ts";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsSortButton} from "../controls/settings_sort_button.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {RichRowCell, RichRowPicture} from "../rich_rows.tsx";
import {error_message} from "../save_status.tsx";
import {FailureBanner, SettingsButton, SettingsFilterInput} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";

type MutedUserRow = {
    user_id: number;
    user_name: string;
    date_muted: number;
    // A user the current user cannot access cannot be unmuted here.
    can_unmute: boolean;
};

export function MutedUsersSection(): JSX.Element {
    const {state, account} = use_app();
    const [filter, set_filter] = createSignal("");
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const sort = create_table_sort<"user_name" | "date_muted">("user_name");
    const now = new Date();

    const rows = createMemo((): MutedUserRow[] =>
        Object.entries(state.muted_users).map(([id, date_muted]) => {
            const user_id = Number(id);
            const user = state.users[user_id];
            return {
                user_id,
                user_name: user?.full_name ?? $t({defaultMessage: "Unknown user"}),
                date_muted,
                can_unmute: user !== undefined,
            };
        }),
    );
    const shown_rows = createMemo(() => {
        const query = filter().trim().toLocaleLowerCase();
        const matching = rows().filter((row) => row.user_name.toLocaleLowerCase().includes(query));
        return sort.sort(matching, {
            user_name: (a, b) => compare_text(a.user_name, b.user_name),
            date_muted: (a, b) => compare_numbers(a.date_muted, b.date_muted),
        });
    });

    const unmute = async ({user_id, user_name}: MutedUserRow): Promise<void> => {
        set_failure(undefined);
        try {
            await unmute_user(account, user_id);
        } catch (error) {
            set_failure(
                $t(
                    {defaultMessage: "Could not unmute {name}: {error}"},
                    {name: user_name, error: error_message(error)},
                ),
            );
        }
    };

    const columns = createMemo(() => [
        {label: $t({defaultMessage: "User"}), sort: sort.column("user_name")},
        {label: $t({defaultMessage: "Date muted"}), sort: sort.column("date_muted")},
        {label: $t({defaultMessage: "Actions"})},
    ]);

    return (
        <div class="settings-personal-list">
            <SettingsListHeader title={$t({defaultMessage: "Muted users"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter muted users"})}
                />
                <SettingsSortButton columns={columns()} />
            </SettingsListHeader>
            <FailureBanner message={failure()} />
            <SettingsTable
                label={$t({defaultMessage: "Muted users"})}
                columns={columns()}
                rich_rows
                filter={filter()}
                has_rows={shown_rows().length > 0}
                empty_message={
                    rows().length === 0
                        ? $t({defaultMessage: "You have not muted any users yet."})
                        : $t({defaultMessage: "No users match your current filter."})
                }
            >
                <LazyRows as="tr" each={shown_rows()} row_key={(row) => row.user_id}>
                    {(row) => {
                        const name_id = createUniqueId();
                        return (
                            <tr class="settings-table-row">
                                <RichRowCell
                                    sign={<RichRowPicture user_id={row().user_id} />}
                                    name_id={name_id}
                                    name={
                                        <SettingsUserPill
                                            user_id={row().user_id}
                                            has_picture={false}
                                        />
                                    }
                                    detail={$t(
                                        {defaultMessage: "Muted {date}"},
                                        {
                                            date: format_day_of_year(
                                                new Date(row().date_muted * 1000),
                                                now,
                                            ),
                                        },
                                    )}
                                />
                                <td class="settings-table-cell settings-table-actions-cell">
                                    <div class="settings-table-actions">
                                        <Show when={row().can_unmute}>
                                            <SettingsButton
                                                variant="danger"
                                                size="compact"
                                                subject_id={name_id}
                                                on_click={() => {
                                                    void unmute(row());
                                                }}
                                            >
                                                {$t({defaultMessage: "Unmute"})}
                                            </SettingsButton>
                                        </Show>
                                    </div>
                                </td>
                            </tr>
                        );
                    }}
                </LazyRows>
            </SettingsTable>
        </div>
    );
}
