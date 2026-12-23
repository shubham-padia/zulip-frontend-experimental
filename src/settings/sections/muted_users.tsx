// The users the current user muted, as zulip/zulip's
// web/src/settings_muted_users.ts and
// templates/settings/muted_users_settings.hbs (Apache-2.0). The list
// updates live from muted_users events.

import "./personal_lists.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";

import {muted_users_schema} from "../../api/register.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import {unmute_user} from "../api/personal_lists.ts";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {error_message} from "../save_status.tsx";
import {SettingsBanner, SettingsButton, SettingsFilterInput} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {SettingsTable} from "../settings_table.tsx";

import {format_settings_date} from "./settings_date.ts";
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

    const rows = createMemo((): MutedUserRow[] => {
        const muted = read_setting(state.settings_data, "muted_users", muted_users_schema) ?? [];
        return muted.map(({id, timestamp}) => {
            const user = state.users[id];
            return {
                user_id: id,
                user_name: user?.full_name ?? $t({defaultMessage: "Unknown user"}),
                date_muted: timestamp,
                can_unmute: user !== undefined,
            };
        });
    });
    const shown_rows = createMemo(() => {
        const query = filter().trim().toLocaleLowerCase();
        const matching = rows().filter((row) => row.user_name.toLocaleLowerCase().includes(query));
        return sort.sort(matching, {
            user_name: (a, b) => compare_text(a.user_name, b.user_name),
            date_muted: (a, b) => compare_numbers(a.date_muted, b.date_muted),
        });
    });

    const unmute = async (user_id: number): Promise<void> => {
        set_failure(undefined);
        try {
            await unmute_user(account, user_id);
        } catch (error) {
            set_failure(error_message(error));
        }
    };

    return (
        <div class="settings-personal-list">
            <SettingsListHeader title={$t({defaultMessage: "Muted users"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter muted users"})}
                />
            </SettingsListHeader>
            <Show when={failure()}>
                {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
            </Show>
            <SettingsTable
                label={$t({defaultMessage: "Muted users"})}
                columns={[
                    {label: $t({defaultMessage: "User"}), sort: sort.column("user_name")},
                    {label: $t({defaultMessage: "Date muted"}), sort: sort.column("date_muted")},
                    {
                        label: $t({defaultMessage: "Actions"}),
                        class: "settings-table-actions-header",
                    },
                ]}
                filter={filter()}
                has_rows={shown_rows().length > 0}
                empty_message={
                    rows().length === 0
                        ? $t({defaultMessage: "You have not muted any users yet."})
                        : $t({defaultMessage: "No users match your current filter."})
                }
            >
                <LazyRows as="tr" each={shown_rows()} row_key={(row) => row.user_id}>
                    {(row) => (
                        <tr class="settings-table-row">
                            <td class="settings-table-cell">{row().user_name}</td>
                            <td class="settings-table-cell">
                                {format_settings_date(row().date_muted, now)}
                            </td>
                            <td class="settings-table-cell settings-table-actions-cell">
                                <div class="settings-table-actions">
                                    <Show when={row().can_unmute}>
                                        <SettingsButton
                                            variant="danger"
                                            size="compact"
                                            on_click={() => {
                                                void unmute(row().user_id);
                                            }}
                                        >
                                            {$t({defaultMessage: "Unmute"})}
                                        </SettingsButton>
                                    </Show>
                                </div>
                            </td>
                        </tr>
                    )}
                </LazyRows>
            </SettingsTable>
        </div>
    );
}
