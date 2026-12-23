// The bots sections of the personal and the organization settings, as
// zulip/zulip's web/src/settings_bots.ts with its bot_list_admin.hbs,
// bot_list.hbs and settings_bot_list_row.hbs templates (Apache-2.0):
// the user's bots, or all of the organization's, active or
// deactivated, with the actions the user may take on each. Bots come
// from the user list, live from realm_user events. The tab is in the
// hash, as "#settings/bots/all-bots".

import "./personal_lists.css";
import "./bots.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {$t} from "../../i18n.ts";
import {DownloadIcon, LinkIcon, UserCogIcon, UserPlusIcon, UserXIcon} from "../../icons.tsx";
import {SegmentedTabs} from "../../layout/segmented_tabs.tsx";
import {create_location_hash} from "../../routing/narrow_route.ts";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {open_user_profile} from "../../user_profile/user_profile_request.ts";
import {role_name} from "../../user_roles.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import {INCOMING_WEBHOOK_BOT_TYPE} from "../api/bots.ts";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {IntegrationUrlDialog} from "../integration_url_dialog.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsFilterInput,
    SettingsSelect,
    error_message,
} from "../settings_controls.tsx";
import {section_tab_of_hash} from "../settings_sections.ts";
import {SettingsTable} from "../settings_table.tsx";

import {
    AddBotDialog,
    DeactivateBotDialog,
    ReactivateBotDialog,
    download_botserverrc,
    download_zuliprc,
    fetch_api_key,
} from "./bot_dialogs.tsx";
import {
    allowed_bot_types,
    bot_type_label,
    botserver_bots,
    can_download_zuliprc,
    can_generate_integration_url,
    can_manage_bot,
    list_bots,
} from "./bots_data.ts";
import {create_kept_listing} from "./kept_listing.ts";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";

type Dialog =
    | {kind: "add"}
    | {kind: "integration_url"; api_key: string}
    | {kind: "deactivate"; bot: User}
    | {kind: "reactivate"; bot: User};

type BotsTab = "all-bots" | "your-bots";

function BotsSection(props: {page: "settings" | "organization"}): JSX.Element {
    const {state, account} = use_app();
    const hash = create_location_hash();
    const tab = createMemo((): BotsTab =>
        section_tab_of_hash(hash()) === "all-bots" ? "all-bots" : "your-bots",
    );
    const [active, set_active] = createSignal(true);
    const [filter, set_filter] = createSignal("");
    const [dialog, set_dialog] = createSignal<Dialog | undefined>(undefined);
    const [downloading_config, set_downloading_config] = createSignal(false);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const sort = create_table_sort<"full_name" | "email" | "role" | "owner" | "bot_type">(
        "full_name",
    );
    const bot_types = createMemo(() => allowed_bot_types(state));

    const owner_of = (bot: User): User | undefined =>
        bot.bot_owner_id === null ? undefined : state.users[bot.bot_owner_id];
    const owner_name = (bot: User): string | undefined => owner_of(bot)?.full_name;

    const bots = createMemo(() => list_bots(state, tab(), active()));
    const listed_bots = create_kept_listing({
        listed: bots,
        active,
        table: () => `${tab()}:${active() ? "active" : "deactivated"}`,
    });
    const shown_bots = createMemo(() => {
        const query = filter().trim().toLowerCase();
        const matching = listed_bots().filter(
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
        tab() === "your-bots"
            ? $t({defaultMessage: "Your bots"})
            : $t({defaultMessage: "All bots"});
    const empty_message = (): string => {
        if (filter().trim() !== "" || !active()) {
            return tab() === "all-bots"
                ? $t({defaultMessage: "No bots match your current filter."})
                : $t({defaultMessage: "None of your bots match your current filter."});
        }
        return tab() === "all-bots"
            ? $t({defaultMessage: "There are no active bots in this organization."})
            : $t({defaultMessage: "You have no active bots"});
    };

    // Runs a row's request, and shows why it failed.
    const run = (request: () => Promise<void>): void => {
        set_failure(undefined);
        void (async () => {
            try {
                await request();
            } catch (error) {
                set_failure(error_message(error));
            }
        })();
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
                <SegmentedTabs
                    class="settings-section-tabs"
                    label={$t({defaultMessage: "Bots"})}
                    value={tab()}
                    tabs={[
                        {key: "all-bots", label: $t({defaultMessage: "All bots"})},
                        {key: "your-bots", label: $t({defaultMessage: "Your bots"})},
                    ]}
                    on_change={(key) => {
                        window.location.hash = `#${props.page}/bots/${key}`;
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
            <Show when={tab() === "your-bots" && botserver_bots(state).length > 0}>
                <div class="settings-botserver-config">
                    <span>
                        {$t({
                            defaultMessage:
                                "Download config of all active outgoing webhook bots in Zulip Botserver format.",
                        })}
                    </span>
                    <SettingsIconButton
                        label={$t({defaultMessage: "Download botserverrc"})}
                        icon={DownloadIcon}
                        disabled={downloading_config()}
                        on_click={() => {
                            run(async () => {
                                set_downloading_config(true);
                                try {
                                    await download_botserverrc(state, account);
                                } finally {
                                    set_downloading_config(false);
                                }
                            });
                        }}
                    />
                </div>
            </Show>
            <SettingsListHeader title={title()}>
                <SettingsSelect
                    class="settings-bots-status-select"
                    value={active() ? "active" : "deactivated"}
                    label={$t({defaultMessage: "Filter by status"})}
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
                    label={$t({defaultMessage: "Filter bots"})}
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
                    filter={filter()}
                    has_rows={shown_bots().length > 0}
                    empty_message={empty_message()}
                >
                    <LazyRows as="tr" each={shown_bots()} row_key={(bot) => bot.user_id}>
                        {(bot) => (
                            <tr
                                class={[
                                    "settings-table-row",
                                    {"settings-bot-row-inactive": !bot().is_active},
                                ]}
                            >
                                <td class="settings-table-cell settings-table-cell-truncate settings-bots-name-column">
                                    <SettingsUserPill user_id={bot().user_id} />
                                </td>
                                <td class="settings-table-cell settings-table-cell-truncate settings-table-cell-muted settings-bots-email-column">
                                    {bot().email}
                                </td>
                                <td class="settings-table-cell">{role_name(bot().role)}</td>
                                <td class="settings-table-cell settings-table-cell-truncate settings-bots-owner-column">
                                    <Show
                                        when={owner_of(bot())}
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
                                    {bot_type_label(bot().bot_type)}
                                </td>
                                <Show when={show_actions()}>
                                    <td class="settings-table-cell settings-table-actions-cell">
                                        <div class="settings-table-actions">
                                            <Show when={can_download_zuliprc(state, bot())}>
                                                <SettingsIconButton
                                                    label={$t({defaultMessage: "Download zuliprc"})}
                                                    icon={DownloadIcon}
                                                    on_click={() => {
                                                        run(async () =>
                                                            download_zuliprc(state, account, bot()),
                                                        );
                                                    }}
                                                />
                                            </Show>
                                            <Show when={can_generate_integration_url(state, bot())}>
                                                <SettingsIconButton
                                                    label={$t({
                                                        defaultMessage:
                                                            "Generate URL for integration",
                                                    })}
                                                    icon={LinkIcon}
                                                    on_click={() => {
                                                        run(async () => {
                                                            const api_key = await fetch_api_key(
                                                                state,
                                                                account,
                                                                bot().user_id,
                                                            );
                                                            set_dialog({
                                                                kind: "integration_url",
                                                                api_key,
                                                            });
                                                        });
                                                    }}
                                                />
                                            </Show>
                                            <Show when={can_manage_bot(state, bot())}>
                                                <SettingsIconButton
                                                    label={$t({defaultMessage: "Manage bot"})}
                                                    icon={UserCogIcon}
                                                    tooltip={
                                                        bot().is_system_bot
                                                            ? $t({
                                                                  defaultMessage:
                                                                      "This bot cannot be managed.",
                                                              })
                                                            : undefined
                                                    }
                                                    disabled={bot().is_system_bot}
                                                    on_click={() => {
                                                        open_user_profile(bot().user_id, "manage");
                                                    }}
                                                />
                                                <Switch>
                                                    <Match when={bot().is_active}>
                                                        <SettingsIconButton
                                                            label={$t({
                                                                defaultMessage: "Deactivate bot",
                                                            })}
                                                            icon={UserXIcon}
                                                            tooltip={
                                                                bot().is_system_bot
                                                                    ? $t({
                                                                          defaultMessage:
                                                                              "This bot cannot be deactivated.",
                                                                      })
                                                                    : undefined
                                                            }
                                                            disabled={bot().is_system_bot}
                                                            intent="danger"
                                                            on_click={() => {
                                                                set_dialog({
                                                                    kind: "deactivate",
                                                                    bot: bot(),
                                                                });
                                                            }}
                                                        />
                                                    </Match>
                                                    <Match when={!bot().is_active}>
                                                        <SettingsIconButton
                                                            label={$t({
                                                                defaultMessage: "Reactivate bot",
                                                            })}
                                                            icon={UserPlusIcon}
                                                            intent="success"
                                                            on_click={() => {
                                                                set_dialog({
                                                                    kind: "reactivate",
                                                                    bot: bot(),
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
                    </LazyRows>
                </SettingsTable>
            </div>
            <Show when={dialog()} keyed>
                {(current) => (
                    <Switch>
                        <Match when={current.kind === "add"}>
                            <AddBotDialog bot_types={bot_types()} on_close={close_dialog} />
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

export function PersonalBotsSection(): JSX.Element {
    return <BotsSection page="settings" />;
}

export function OrganizationBotsSection(): JSX.Element {
    return <BotsSection page="organization" />;
}
