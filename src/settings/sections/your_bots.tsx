// The bots section of personal settings, as zulip/zulip's
// web/src/settings_bots.ts and templates/settings/bot_list.hbs
// (Apache-2.0): the user's bots, or all of the organization's, active
// or deactivated, with the actions the user may take on each. Bots
// come from the user list, live from realm_user events. The tab is in
// the hash, as "#settings/bots/all-bots".

import "./personal_lists.css";
import "./bots.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {$t} from "../../i18n.ts";
import {user_role_label} from "../../layout/personal_menu.tsx";
import {create_location_hash} from "../../routing/narrow_route.ts";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {INCOMING_WEBHOOK_BOT_TYPE} from "../api/bots.ts";
import {SettingsIconButton, SettingsListHeader} from "../controls/settings_list.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {IntegrationUrlDialog} from "../integration_url_dialog.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsButtonGroup,
    SettingsFilterInput,
    SettingsSelect,
    error_message,
} from "../settings_controls.tsx";
import {section_tab_of_hash} from "../settings_sections.ts";
import {SettingsTable} from "../settings_table.tsx";

import {
    AddBotDialog,
    ApiKeyDialog,
    DeactivateBotDialog,
    ManageBotDialog,
    ReactivateBotDialog,
    download_zuliprc,
    fetch_api_key,
} from "./bot_dialogs.tsx";
import {
    allowed_bot_types,
    bot_type_label,
    can_download_zuliprc,
    can_generate_integration_url,
    can_manage_bot,
    list_bots,
} from "./bots_data.ts";
import {
    DownloadIcon,
    LinkIcon,
    UserCogIcon,
    UserPlusIcon,
    UserXIcon,
} from "./personal_list_icons.tsx";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";

type Dialog =
    | {kind: "add"}
    | {kind: "manage"; bot: User}
    | {kind: "api_key"; bot: User}
    | {kind: "integration_url"; api_key: string}
    | {kind: "deactivate"; bot: User}
    | {kind: "reactivate"; bot: User};

export function YourBotsSection(): JSX.Element {
    const {state, account} = use_app();
    const hash = create_location_hash();
    const scope = createMemo((): "your" | "all" =>
        section_tab_of_hash(hash()) === "all-bots" ? "all" : "your",
    );
    const [active, set_active] = createSignal(true);
    const [filter, set_filter] = createSignal("");
    const [dialog, set_dialog] = createSignal<Dialog | undefined>(undefined);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const sort = create_table_sort<"full_name" | "email" | "role" | "owner" | "bot_type">(
        "full_name",
    );
    const bot_types = createMemo(() => allowed_bot_types(state));

    const owner_name = (bot: User): string | undefined =>
        bot.bot_owner_id === null ? undefined : state.users[bot.bot_owner_id]?.full_name;

    const bots = createMemo(() => list_bots(state, scope(), active()));
    const shown_bots = createMemo(() => {
        const query = filter().trim().toLowerCase();
        const matching = bots().filter(
            (bot) =>
                bot.full_name.toLowerCase().includes(query) ||
                bot.email.toLowerCase().includes(query),
        );
        return sort.sort(matching, {
            full_name: (a, b) => compare_text(a.full_name, b.full_name),
            email: (a, b) => compare_text(a.email, b.email),
            role: (a, b) => compare_numbers(a.role, b.role),
            // As settings_bots.sort_bot_owner: bots without an owner
            // last.
            owner(a, b) {
                const a_owner = owner_name(a);
                const b_owner = owner_name(b);
                if (a_owner === undefined || b_owner === undefined) {
                    return Number(a_owner === undefined) - Number(b_owner === undefined);
                }
                return compare_text(a_owner, b_owner);
            },
            bot_type: (a, b) =>
                compare_text(bot_type_label(a.bot_type), bot_type_label(b.bot_type)),
        });
    });
    // As settings_bots.update_actions_column_visibility.
    const show_actions = createMemo(() =>
        shown_bots().some((bot) => can_manage_bot(state, bot) || can_download_zuliprc(state, bot)),
    );

    const title = (): string =>
        scope() === "your" ? $t({defaultMessage: "Your bots"}) : $t({defaultMessage: "All bots"});
    const empty_message = (): string => {
        if (bots().length > 0) {
            return scope() === "all"
                ? $t({defaultMessage: "No bots match your current filter."})
                : $t({defaultMessage: "None of your bots match your current filter."});
        }
        return scope() === "all"
            ? $t({defaultMessage: "There are no active bots in this organization."})
            : $t({defaultMessage: "You have no active bots"});
    };

    const close_dialog = (): void => {
        set_dialog(undefined);
    };

    return (
        <div class="settings-personal-list">
            <Show when={bot_types().length === 0 || !bot_types().includes(1)}>
                <SettingsBanner variant="info">
                    {bot_types().includes(INCOMING_WEBHOOK_BOT_TYPE)
                        ? $t({defaultMessage: "You can create bots that can only send messages."})
                        : $t({defaultMessage: "You do not have permission to create bots."})}
                </SettingsBanner>
            </Show>
            <div class="settings-bots-top-row">
                <SettingsButtonGroup
                    label={$t({defaultMessage: "Bots"})}
                    value={scope()}
                    options={[
                        {value: "all", label: $t({defaultMessage: "All bots"})},
                        {value: "your", label: $t({defaultMessage: "Your bots"})},
                    ]}
                    on_change={(value) => {
                        window.location.hash =
                            value === "all"
                                ? "#settings/bots/all-bots"
                                : "#settings/bots/your-bots";
                    }}
                />
                <Show when={bot_types().length > 0}>
                    <SettingsButton
                        variant="quiet"
                        on_click={() => {
                            set_dialog({kind: "add"});
                        }}
                    >
                        {$t({defaultMessage: "Add a new bot"})}
                    </SettingsButton>
                </Show>
            </div>
            <SettingsListHeader title={title()}>
                <SettingsSelect
                    class="settings-bots-status-select"
                    value={active() ? "active" : "deactivated"}
                    label={$t({defaultMessage: "Bot status"})}
                    options={[
                        {value: "active", label: $t({defaultMessage: "Active"})},
                        {value: "deactivated", label: $t({defaultMessage: "Deactivated"})},
                    ]}
                    on_change={(value) => {
                        set_active(value === "active");
                    }}
                />
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    placeholder={$t({defaultMessage: "Filter"})}
                />
            </SettingsListHeader>
            <Show when={failure()}>
                {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
            </Show>
            <div class="settings-bots-table">
                <SettingsTable
                    label={title()}
                    columns={[
                        {
                            label: $t({defaultMessage: "Name"}),
                            sort: sort.column("full_name"),
                            class: "settings-bots-name-column",
                        },
                        {
                            label: $t({defaultMessage: "Email"}),
                            sort: sort.column("email"),
                            class: "settings-bots-email-column",
                        },
                        {label: $t({defaultMessage: "Role"}), sort: sort.column("role")},
                        {
                            label: $t({defaultMessage: "Owner"}),
                            sort: sort.column("owner"),
                            class: "settings-bots-owner-column",
                        },
                        {
                            label: $t({defaultMessage: "Bot type"}),
                            sort: sort.column("bot_type"),
                            class: "settings-bots-type-column",
                        },
                        ...(show_actions()
                            ? [
                                  {
                                      label: $t({defaultMessage: "Actions"}),
                                      class: "settings-table-actions-header",
                                  },
                              ]
                            : []),
                    ]}
                    has_rows={shown_bots().length > 0}
                    empty_message={empty_message()}
                >
                    <For each={shown_bots()}>
                        {(bot) => (
                            <tr
                                class={[
                                    "settings-table-row",
                                    {"settings-bot-row-inactive": !bot.is_active},
                                ]}
                            >
                                <td class="settings-table-cell settings-table-cell-truncate settings-bots-name-column">
                                    <SettingsUserPill user_id={bot.user_id} />
                                </td>
                                <td class="settings-table-cell settings-table-cell-truncate settings-table-cell-muted settings-bots-email-column">
                                    {bot.email}
                                </td>
                                <td class="settings-table-cell">{user_role_label(bot.role)}</td>
                                <td class="settings-table-cell settings-table-cell-truncate settings-bots-owner-column">
                                    <Show
                                        when={
                                            bot.bot_owner_id !== null &&
                                            state.users[bot.bot_owner_id]
                                        }
                                        fallback={$t({defaultMessage: "No owner"})}
                                    >
                                        {(owner) => (
                                            <SettingsUserPill
                                                user_id={owner().user_id}
                                                mark_current_user={false}
                                            />
                                        )}
                                    </Show>
                                </td>
                                <td class="settings-table-cell settings-bots-type-column">
                                    {bot_type_label(bot.bot_type)}
                                </td>
                                <Show when={show_actions()}>
                                    <td class="settings-table-cell settings-table-actions-cell">
                                        <div class="settings-table-actions">
                                            <Show when={can_download_zuliprc(state, bot)}>
                                                <SettingsIconButton
                                                    label={$t({defaultMessage: "Download zuliprc"})}
                                                    icon={DownloadIcon}
                                                    class="settings-icon-button-brand"
                                                    on_click={() => {
                                                        void (async () => {
                                                            set_failure(undefined);
                                                            try {
                                                                await download_zuliprc(
                                                                    state,
                                                                    account,
                                                                    bot,
                                                                );
                                                            } catch (error) {
                                                                set_failure(error_message(error));
                                                            }
                                                        })();
                                                    }}
                                                />
                                            </Show>
                                            <Show when={can_generate_integration_url(state, bot)}>
                                                <SettingsIconButton
                                                    label={$t({
                                                        defaultMessage:
                                                            "Generate URL for integration",
                                                    })}
                                                    icon={LinkIcon}
                                                    class="settings-icon-button-brand"
                                                    on_click={() => {
                                                        void (async () => {
                                                            set_failure(undefined);
                                                            try {
                                                                set_dialog({
                                                                    kind: "integration_url",
                                                                    api_key: await fetch_api_key(
                                                                        state,
                                                                        account,
                                                                        bot.user_id,
                                                                    ),
                                                                });
                                                            } catch (error) {
                                                                set_failure(error_message(error));
                                                            }
                                                        })();
                                                    }}
                                                />
                                            </Show>
                                            <Show when={can_manage_bot(state, bot)}>
                                                <SettingsIconButton
                                                    label={$t({defaultMessage: "Manage bot"})}
                                                    icon={UserCogIcon}
                                                    class="settings-icon-button-brand"
                                                    on_click={() => {
                                                        set_dialog({kind: "manage", bot});
                                                    }}
                                                />
                                                <Switch>
                                                    <Match when={bot.is_active}>
                                                        <SettingsIconButton
                                                            label={$t({
                                                                defaultMessage: "Deactivate bot",
                                                            })}
                                                            icon={UserXIcon}
                                                            variant="danger"
                                                            on_click={() => {
                                                                set_dialog({
                                                                    kind: "deactivate",
                                                                    bot,
                                                                });
                                                            }}
                                                        />
                                                    </Match>
                                                    <Match when={!bot.is_active}>
                                                        <SettingsIconButton
                                                            label={$t({
                                                                defaultMessage: "Reactivate bot",
                                                            })}
                                                            icon={UserPlusIcon}
                                                            class="settings-icon-button-success"
                                                            on_click={() => {
                                                                set_dialog({
                                                                    kind: "reactivate",
                                                                    bot,
                                                                });
                                                            }}
                                                        />
                                                    </Match>
                                                </Switch>
                                            </Show>
                                        </div>
                                    </td>
                                </Show>
                            </tr>
                        )}
                    </For>
                </SettingsTable>
            </div>
            <Show when={dialog()} keyed>
                {(current) => (
                    <Switch>
                        <Match when={current.kind === "add"}>
                            <AddBotDialog bot_types={bot_types()} on_close={close_dialog} />
                        </Match>
                        <Match when={current.kind === "manage" && current}>
                            {(manage) => (
                                <ManageBotDialog
                                    bot={manage().bot}
                                    on_close={close_dialog}
                                    on_show_api_key={() => {
                                        set_dialog({kind: "api_key", bot: manage().bot});
                                    }}
                                    on_deactivate={() => {
                                        set_dialog({kind: "deactivate", bot: manage().bot});
                                    }}
                                    on_reactivate={() => {
                                        set_dialog({kind: "reactivate", bot: manage().bot});
                                    }}
                                />
                            )}
                        </Match>
                        <Match when={current.kind === "api_key" && current}>
                            {(api_key) => (
                                <ApiKeyDialog bot={api_key().bot} on_close={close_dialog} />
                            )}
                        </Match>
                        <Match when={current.kind === "deactivate" && current}>
                            {(deactivate) => (
                                <DeactivateBotDialog
                                    bot={deactivate().bot}
                                    on_close={close_dialog}
                                />
                            )}
                        </Match>
                        <Match when={current.kind === "integration_url" && current}>
                            {(integration_url) => (
                                <IntegrationUrlDialog
                                    api_key={integration_url().api_key}
                                    on_close={close_dialog}
                                />
                            )}
                        </Match>
                        <Match when={current.kind === "reactivate" && current}>
                            {(reactivate) => (
                                <ReactivateBotDialog
                                    bot={reactivate().bot}
                                    on_close={close_dialog}
                                />
                            )}
                        </Match>
                    </Switch>
                )}
            </Show>
        </div>
    );
}
