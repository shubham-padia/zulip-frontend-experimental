// The bots sections of the personal and the organization settings, as
// zulip/zulip's web/src/settings_bots.ts with its bot_list_admin.hbs,
// bot_list.hbs and settings_bot_list_row.hbs templates (Apache-2.0):
// the user's bots, or all of the organization's, active or
// deactivated. A row opens to what the user may do with its bot. Bots come
// from the user list, live from realm_user events. The tab is in the
// hash, as "#settings/bots/all-bots".

import "./people_table.css";
import "./personal_lists.css";
import "./bots.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";

import {$t} from "../../i18n.ts";
import {DownloadIcon} from "../../icons.tsx";
import {Tabs} from "../../layout/tabs.tsx";
import {create_location_hash} from "../../routing/narrow_route.ts";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import {INCOMING_WEBHOOK_BOT_TYPE} from "../api/bots.ts";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsAddButton, SettingsListHeader} from "../controls/settings_list_header.tsx";
import {error_message} from "../save_status.tsx";
import {
    FailureBanner,
    SettingsBanner,
    SettingsFilterInput,
    SettingsSelect,
} from "../settings_controls.tsx";
import {section_tab_of_hash} from "../settings_sections.ts";
import {SettingsTable} from "../settings_table.tsx";

import {download_botserverrc} from "./bot_config.ts";
import {BotRow} from "./bot_row.tsx";
import {
    bot_owner,
    bot_type_label,
    botserver_bots,
    get_allowed_bot_types,
    list_bots,
} from "./bots_data.ts";
import type {BotDialog} from "./bots_section_dialogs.tsx";
import {BotDialogs} from "./bots_section_dialogs.tsx";
import {create_kept_listing} from "./kept_listing.ts";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";

// Sends a request, and shows above the list why it failed.
type RunRequest = (request: () => Promise<void>) => void;

type BotsTab = "all-bots" | "your-bots";

// The botserverrc file of the user's outgoing webhook bots.
function BotserverConfig(props: {run: RunRequest}): JSX.Element {
    const {state, account} = use_app();
    const [downloading_config, set_downloading_config] = createSignal(false);
    return (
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
                    props.run(async () => {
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
    );
}

function BotsSection(props: {page: "settings" | "organization"}): JSX.Element {
    const {state} = use_app();
    const hash = create_location_hash();
    const tab = createMemo((): BotsTab =>
        section_tab_of_hash(hash()) === "all-bots" ? "all-bots" : "your-bots",
    );
    const [active, set_active] = createSignal(true);
    const [filter, set_filter] = createSignal("");
    // One row at a time shows its details.
    const [open_bot_id, set_open_bot_id] = createSignal<number | undefined>(undefined);
    const [dialog, set_dialog] = createSignal<BotDialog | undefined>(undefined);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const sort = create_table_sort<"full_name" | "email" | "role" | "owner" | "bot_type">(
        "full_name",
    );
    const bot_types = createMemo(() => get_allowed_bot_types(state));

    const owner_name = (bot: User): string | undefined => bot_owner(state, bot)?.full_name;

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

    // Sends a request, and shows why it failed.
    const run = (request: () => Promise<void>): void => {
        set_failure(undefined);
        void (async () => {
            try {
                await request();
            } catch (error) {
                set_failure(
                    $t(
                        {defaultMessage: "Could not download botserverrc: {error}"},
                        {error: error_message(error)},
                    ),
                );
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
            <Tabs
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
            <Show when={tab() === "your-bots" && botserver_bots(state).length > 0}>
                <BotserverConfig run={run} />
            </Show>
            <SettingsListHeader title={undefined}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter bots"})}
                />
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
                <Show when={bot_types().length > 0}>
                    <SettingsAddButton
                        text={$t({defaultMessage: "Add a new bot"})}
                        on_click={() => {
                            set_dialog({kind: "add"});
                        }}
                    />
                </Show>
            </SettingsListHeader>
            <FailureBanner message={failure()} />
            <div class="settings-bots-table">
                <SettingsTable
                    label={title()}
                    columns={[
                        {
                            label: $t({defaultMessage: "Name"}),
                            sort: sort.column("full_name"),
                            other_sorts: [
                                {
                                    label: $t({defaultMessage: "Email"}),
                                    sort: sort.column("email"),
                                },
                            ],
                            class: "person-cell",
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
                        {
                            label: (
                                <span class="visually-hidden">
                                    {$t({defaultMessage: "Details"})}
                                </span>
                            ),
                            class: "settings-table-actions-header",
                        },
                    ]}
                    filter={filter()}
                    has_rows={shown_bots().length > 0}
                    empty_message={empty_message()}
                >
                    <LazyRows as="tr" each={shown_bots()} row_key={(bot) => bot.user_id}>
                        {(bot) => (
                            <BotRow
                                bot={bot()}
                                is_open={open_bot_id() === bot().user_id}
                                on_toggle={() => {
                                    const {user_id} = bot();
                                    set_open_bot_id((open_id) =>
                                        open_id === user_id ? undefined : user_id,
                                    );
                                }}
                                open_dialog={set_dialog}
                            />
                        )}
                    </LazyRows>
                </SettingsTable>
            </div>
            <Show when={dialog()} keyed>
                {(current) => (
                    <BotDialogs dialog={current} bot_types={bot_types()} on_close={close_dialog} />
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
