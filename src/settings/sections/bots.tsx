// The organization's bots, as zulip/zulip's web/src/settings_bots.ts
// and settings_users.ts in their administrator view, with the
// bot_list_admin.hbs and settings_bot_list_row.hbs templates
// (Apache-2.0). The tab is in the hash, as "#organization/bots/
// your-bots".

import "./people_table.css";
import "./bots.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../../i18n.ts";
import {create_location_hash} from "../../routing/narrow_route.ts";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {get_bot_api_key, update_bot} from "../api/users.ts";
import {SettingsIconButton} from "../controls/settings_action_icons.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsTabSwitcher} from "../controls/settings_tab_switcher.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {IntegrationUrlDialog} from "../integration_url_dialog.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsField,
    SettingsFilterInput,
    SettingsSelect,
    SettingsTextInput,
    error_message,
} from "../settings_controls.tsx";
import {is_organization_admin, is_organization_owner} from "../settings_permissions.ts";
import {section_tab_of_hash} from "../settings_sections.ts";
import {SettingsTable} from "../settings_table.tsx";

import {AddBotDialog, fetch_api_key} from "./bot_dialogs.tsx";
import {allowed_bot_types, can_generate_integration_url} from "./bots_data.ts";
import type {SortState} from "./people_data.ts";
import {
    GENERIC_BOT,
    ROLE_MEMBER,
    ROLE_OWNER,
    bot_type_name,
    compare_strings,
    next_sort,
    read_system_bot_ids,
    role_name,
    role_values,
    sorted_by,
} from "./people_data.ts";
import {DeactivateBotDialog, ReactivateUserDialog} from "./user_dialogs.tsx";

// The web app's MAX_BOT_NAME_LENGTH; the server checks it.
const MAX_BOT_NAME_LENGTH = 100;

// The content of a bot's zuliprc, as the web app's bot_helper.ts.
export function zuliprc_content(email: string, api_key: string, realm_url: string): string {
    return `[api]\nemail=${email}\nkey=${api_key}\nsite=${realm_url}\n`;
}

function download_file(name: string, content: string): void {
    const link = document.createElement("a");
    link.href = `data:application/octet-stream;charset=utf-8,${encodeURIComponent(content)}`;
    link.download = name;
    link.click();
}

type BotsTab = "all-bots" | "your-bots";
type BotDialog = {kind: "edit" | "deactivate" | "reactivate"; bot_id: number};

function EditBotDialog(props: {
    bot_id: number;
    on_close: () => void;
    on_change_active: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const bot = (): User | undefined => state.users[props.bot_id];
    const [full_name, set_full_name] = createSignal(bot()?.full_name ?? "");
    const [role, set_role] = createSignal(bot()?.role ?? ROLE_MEMBER);
    const [owner_id, set_owner_id] = createSignal(bot()?.bot_owner_id ?? null);
    const is_owner = createMemo(() => is_organization_owner(state));
    const owners = createMemo(() =>
        Object.values(state.users)
            .filter((user) => user.is_active && !user.is_bot)
            .toSorted((a, b) => compare_strings(a.full_name, b.full_name)),
    );
    const name_id = createUniqueId();
    const user_id_id = createUniqueId();
    const role_id = createUniqueId();
    const type_id = createUniqueId();
    const owner_select_id = createUniqueId();
    // A deactivated owner is not an option, but stays shown by name.
    const owner_name = (): string => {
        const owner = owner_id();
        return owner === null
            ? $t({defaultMessage: "No owner"})
            : (state.users[owner]?.full_name ?? "");
    };
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Manage bot"})}
            submit_label={$t({defaultMessage: "Save changes"})}
            on_submit={async () => {
                const before = bot();
                const changes: {full_name?: string; role?: number; bot_owner_id?: number} = {};
                if (full_name() !== before?.full_name) {
                    changes.full_name = full_name();
                }
                if (role() !== before?.role) {
                    changes.role = role();
                }
                const owner = owner_id();
                if (owner !== null && owner !== before?.bot_owner_id) {
                    changes.bot_owner_id = owner;
                }
                if (Object.keys(changes).length > 0) {
                    await update_bot(account, props.bot_id, changes);
                }
            }}
            on_close={props.on_close}
        >
            <div class="edit-bot-form">
                <SettingsField label={$t({defaultMessage: "Name"})} for_id={name_id}>
                    <SettingsTextInput
                        id={name_id}
                        value={full_name()}
                        maxlength={MAX_BOT_NAME_LENGTH}
                        on_input={set_full_name}
                    />
                </SettingsField>
                <SettingsField label={$t({defaultMessage: "User ID"})} for_id={user_id_id}>
                    <input
                        id={user_id_id}
                        type="text"
                        class="settings-text-input"
                        value={String(props.bot_id)}
                        readonly
                    />
                </SettingsField>
                <SettingsField
                    label={$t({defaultMessage: "Role"})}
                    for_id={role_id}
                    help_url="/help/user-roles"
                >
                    <SettingsSelect
                        id={role_id}
                        value={String(role())}
                        disabled={bot()?.role === ROLE_OWNER && !is_owner()}
                        options={role_values
                            .filter((value) => value !== ROLE_OWNER || is_owner())
                            .map((value) => ({value: String(value), label: role_name(value)}))}
                        on_change={(value) => {
                            set_role(Number(value));
                        }}
                    />
                </SettingsField>
                <SettingsField label={$t({defaultMessage: "Bot type"})} for_id={type_id}>
                    <input
                        id={type_id}
                        type="text"
                        class="settings-text-input"
                        value={bot_type_name(bot()?.bot_type ?? null)}
                        readonly
                    />
                </SettingsField>
                <SettingsField label={$t({defaultMessage: "Owner"})} for_id={owner_select_id}>
                    <SettingsDropdown
                        id={owner_select_id}
                        value={owner_id() ?? undefined}
                        disabled={!is_organization_admin(state)}
                        text_if_value_not_in_options={owner_name()}
                        options={owners().map((user) => ({
                            value: user.user_id,
                            name: user.full_name,
                        }))}
                        on_change={set_owner_id}
                    />
                </SettingsField>
                <div class="edit-bot-active">
                    <Show
                        when={bot()?.is_active}
                        fallback={
                            <SettingsButton variant="quiet" on_click={props.on_change_active}>
                                {$t({defaultMessage: "Reactivate bot"})}
                            </SettingsButton>
                        }
                    >
                        <SettingsButton variant="danger" on_click={props.on_change_active}>
                            {$t({defaultMessage: "Deactivate bot"})}
                        </SettingsButton>
                    </Show>
                </div>
            </div>
        </SettingsDialog>
    );
}

export function BotsSection(): JSX.Element {
    const {state, account} = use_app();
    const hash = create_location_hash();
    const tab = createMemo((): BotsTab =>
        section_tab_of_hash(hash()) === "your-bots" ? "your-bots" : "all-bots",
    );
    const [status, set_status] = createSignal<"active" | "deactivated">("active");
    const [text, set_text] = createSignal("");
    const [sort, set_sort] = createSignal<SortState<string>>({
        key: "full_name",
        direction: "ascending",
    });
    const [dialog, set_dialog] = createSignal<BotDialog | undefined>(undefined);
    const [adding, set_adding] = createSignal(false);
    const bot_types = createMemo(() => allowed_bot_types(state));
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const [integration_api_key, set_integration_api_key] = createSignal<string | undefined>(
        undefined,
    );
    const is_admin = createMemo(() => is_organization_admin(state));
    const system_bot_ids = createMemo(() => read_system_bot_ids(state.settings_data));

    const owner_name = (bot: User): string => {
        const owner = bot.bot_owner_id === null ? undefined : state.users[bot.bot_owner_id];
        return owner?.full_name ?? "";
    };
    const bots = createMemo(() =>
        Object.values(state.users).filter(
            (user) =>
                user.is_bot &&
                (tab() === "all-bots" || user.bot_owner_id === state.current_user_id),
        ),
    );
    const compare = (key: string): ((a: User, b: User) => number) => {
        switch (key) {
            case "email":
                return (a, b) => compare_strings(a.email, b.email);
            case "role":
                return (a, b) => a.role - b.role;
            case "bot_owner":
                return (a, b) => compare_strings(owner_name(a), owner_name(b));
            case "bot_type":
                return (a, b) =>
                    compare_strings(bot_type_name(a.bot_type), bot_type_name(b.bot_type));
            default:
                return (a, b) =>
                    compare_strings(a.full_name.toLowerCase(), b.full_name.toLowerCase());
        }
    };
    const rows = createMemo(() => {
        const query = text().trim().toLowerCase();
        const filtered = bots().filter(
            (bot) =>
                bot.is_active === (status() === "active") &&
                (bot.full_name.toLowerCase().includes(query) ||
                    bot.email.toLowerCase().includes(query)),
        );
        return sorted_by(filtered, compare(sort().key), sort().direction);
    });
    const column = (
        label: string,
        key: string,
        class_name?: string,
    ): {
        label: string;
        class?: string;
        sort: {sorted: "ascending" | "descending" | undefined; on_sort: () => void};
    } => ({
        label,
        ...(class_name !== undefined && {class: class_name}),
        sort: {
            sorted: sort().key === key ? sort().direction : undefined,
            on_sort() {
                set_sort((current) => next_sort(current, key));
            },
        },
    });
    const columns = createMemo(() => [
        column($t({defaultMessage: "Name"}), "full_name", "settings-bots-name-column"),
        column($t({defaultMessage: "Email"}), "email", "settings-bots-email-column"),
        column($t({defaultMessage: "Role"}), "role"),
        column($t({defaultMessage: "Owner"}), "bot_owner", "settings-bots-owner-column"),
        column($t({defaultMessage: "Bot type"}), "bot_type", "settings-bots-type-column"),
        {label: $t({defaultMessage: "Actions"}), class: "settings-actions-column"},
    ]);
    const can_manage = (bot: User): boolean =>
        is_admin() || bot.bot_owner_id === state.current_user_id;
    const download_zuliprc = async (bot: User): Promise<void> => {
        try {
            const api_key = await get_bot_api_key(account, bot.user_id);
            download_file("zuliprc", zuliprc_content(bot.email, api_key, state.realm.realm_url));
            set_failure(undefined);
        } catch (error) {
            set_failure(error_message(error));
        }
    };
    const open_integration_url = async (bot: User): Promise<void> => {
        try {
            set_integration_api_key(await fetch_api_key(state, account, bot.user_id));
            set_failure(undefined);
        } catch (error) {
            set_failure(error_message(error));
        }
    };
    const title = (): string =>
        tab() === "all-bots" ? $t({defaultMessage: "All bots"}) : $t({defaultMessage: "Your bots"});
    const close = (): void => {
        set_dialog(undefined);
    };

    return (
        <div class="bots-section">
            <div class="settings-bots-top-row">
                <SettingsTabSwitcher<BotsTab>
                    label={$t({defaultMessage: "Bots"})}
                    value={tab()}
                    tabs={[
                        {key: "all-bots", label: $t({defaultMessage: "All bots"})},
                        {key: "your-bots", label: $t({defaultMessage: "Your bots"})},
                    ]}
                    on_change={(key) => {
                        window.location.hash = `#organization/bots/${key}`;
                    }}
                />
                <Show when={bot_types().length > 0}>
                    <SettingsButton
                        variant="quiet"
                        on_click={() => {
                            set_adding(true);
                        }}
                    >
                        {$t({defaultMessage: "Add a new bot"})}
                    </SettingsButton>
                </Show>
            </div>
            <SettingsListHeader title={title()}>
                <SettingsSelect
                    label={$t({defaultMessage: "Filter by status"})}
                    value={status()}
                    options={[
                        {value: "active", label: $t({defaultMessage: "Active"})},
                        {value: "deactivated", label: $t({defaultMessage: "Deactivated"})},
                    ]}
                    on_change={(value) => {
                        set_status(value === "deactivated" ? "deactivated" : "active");
                    }}
                />
                <SettingsFilterInput value={text()} on_input={set_text} />
            </SettingsListHeader>
            <Show when={failure()}>
                {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
            </Show>
            <div class="settings-bots-table">
                <SettingsTable
                    label={title()}
                    columns={columns()}
                    has_rows={rows().length > 0}
                    empty_message={
                        bots().some((bot) => bot.is_active === (status() === "active"))
                            ? $t({defaultMessage: "No bots match your current filter."})
                            : status() === "active"
                              ? $t({
                                    defaultMessage:
                                        "There are no active bots in this organization.",
                                })
                              : $t({
                                    defaultMessage:
                                        "There are no deactivated bots in this organization.",
                                })
                    }
                >
                    <For each={rows()}>
                        {(bot) => {
                            const is_system_bot = (): boolean => system_bot_ids().has(bot.user_id);
                            return (
                                <tr class="settings-table-row">
                                    <td class="settings-table-cell settings-table-cell-truncate settings-bots-name-column">
                                        <SettingsUserPill user_id={bot.user_id} />
                                    </td>
                                    <td class="settings-table-cell settings-table-cell-truncate settings-table-cell-muted settings-bots-email-column">
                                        {bot.email}
                                    </td>
                                    <td class="settings-table-cell">{role_name(bot.role)}</td>
                                    <td class="settings-table-cell settings-table-cell-truncate settings-bots-owner-column">
                                        <Show
                                            when={
                                                bot.bot_owner_id !== null &&
                                                state.users[bot.bot_owner_id] !== undefined
                                                    ? bot.bot_owner_id
                                                    : undefined
                                            }
                                            fallback={$t({defaultMessage: "No owner"})}
                                        >
                                            {(owner_id) => (
                                                <SettingsUserPill
                                                    user_id={owner_id()}
                                                    mark_current_user={false}
                                                />
                                            )}
                                        </Show>
                                    </td>
                                    <td class="settings-table-cell settings-bots-type-column">
                                        {bot_type_name(bot.bot_type)}
                                    </td>
                                    <td class="settings-table-cell settings-actions-column">
                                        <span class="settings-row-actions">
                                            <Show
                                                when={
                                                    bot.bot_owner_id === state.current_user_id &&
                                                    bot.bot_type === GENERIC_BOT
                                                }
                                            >
                                                <SettingsIconButton
                                                    icon="download"
                                                    label={$t({defaultMessage: "Download zuliprc"})}
                                                    on_click={() => {
                                                        void download_zuliprc(bot);
                                                    }}
                                                />
                                            </Show>
                                            <Show when={can_generate_integration_url(state, bot)}>
                                                <SettingsIconButton
                                                    icon="link"
                                                    label={$t({
                                                        defaultMessage:
                                                            "Generate URL for integration",
                                                    })}
                                                    on_click={() => {
                                                        void open_integration_url(bot);
                                                    }}
                                                />
                                            </Show>
                                            <Show when={can_manage(bot)}>
                                                <SettingsIconButton
                                                    icon="user-cog"
                                                    label={$t({defaultMessage: "Manage bot"})}
                                                    title={
                                                        is_system_bot()
                                                            ? $t({
                                                                  defaultMessage:
                                                                      "This bot cannot be managed.",
                                                              })
                                                            : undefined
                                                    }
                                                    disabled={is_system_bot()}
                                                    on_click={() => {
                                                        set_dialog({
                                                            kind: "edit",
                                                            bot_id: bot.user_id,
                                                        });
                                                    }}
                                                />
                                                <Show
                                                    when={bot.is_active}
                                                    fallback={
                                                        <SettingsIconButton
                                                            icon="user-plus"
                                                            intent="success"
                                                            label={$t({
                                                                defaultMessage: "Reactivate",
                                                            })}
                                                            on_click={() => {
                                                                set_dialog({
                                                                    kind: "reactivate",
                                                                    bot_id: bot.user_id,
                                                                });
                                                            }}
                                                        />
                                                    }
                                                >
                                                    <SettingsIconButton
                                                        icon="user-x"
                                                        intent="danger"
                                                        label={$t({defaultMessage: "Deactivate"})}
                                                        title={
                                                            is_system_bot()
                                                                ? $t({
                                                                      defaultMessage:
                                                                          "This bot cannot be deactivated.",
                                                                  })
                                                                : undefined
                                                        }
                                                        disabled={is_system_bot()}
                                                        on_click={() => {
                                                            set_dialog({
                                                                kind: "deactivate",
                                                                bot_id: bot.user_id,
                                                            });
                                                        }}
                                                    />
                                                </Show>
                                            </Show>
                                        </span>
                                    </td>
                                </tr>
                            );
                        }}
                    </For>
                </SettingsTable>
            </div>
            <Show when={adding()}>
                <AddBotDialog
                    bot_types={bot_types()}
                    on_close={() => {
                        set_adding(false);
                    }}
                />
            </Show>
            <Show when={dialog()}>
                {(current) => (
                    <Switch>
                        <Match when={current().kind === "edit"}>
                            <EditBotDialog
                                bot_id={current().bot_id}
                                on_close={close}
                                on_change_active={() => {
                                    const bot_id = current().bot_id;
                                    const active = state.users[bot_id]?.is_active ?? false;
                                    set_dialog({
                                        kind: active ? "deactivate" : "reactivate",
                                        bot_id,
                                    });
                                }}
                            />
                        </Match>
                        <Match when={current().kind === "deactivate"}>
                            <DeactivateBotDialog bot_id={current().bot_id} on_close={close} />
                        </Match>
                        <Match when={current().kind === "reactivate"}>
                            <ReactivateUserDialog user_id={current().bot_id} on_close={close} />
                        </Match>
                    </Switch>
                )}
            </Show>
            <Show when={integration_api_key()}>
                {(api_key) => (
                    <IntegrationUrlDialog
                        api_key={api_key()}
                        on_close={() => {
                            set_integration_api_key(undefined);
                        }}
                    />
                )}
            </Show>
        </div>
    );
}
