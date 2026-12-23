// One bot of the bots sections, with the actions the user may take on
// it, as zulip/zulip's settings_bot_list_row.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {$t} from "../../i18n.ts";
import {DownloadIcon, LinkIcon, UserCogIcon, UserPlusIcon, UserXIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {open_user_profile} from "../../user_profile/user_profile_request.ts";
import {role_name} from "../../user_roles.ts";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";

import {download_zuliprc, fetch_api_key} from "./bot_dialogs.tsx";
import {
    bot_owner,
    bot_type_label,
    can_download_zuliprc,
    can_generate_integration_url,
    can_manage_bot,
} from "./bots_data.ts";
import type {BotDialog} from "./bots_section_dialogs.tsx";

// Sends a request, and shows above the list why it failed.
export type RunRequest = (request: () => Promise<void>) => void;

function BotActions(props: {
    bot: User;
    run: RunRequest;
    open_dialog: (dialog: BotDialog) => void;
}): JSX.Element {
    const {state, account} = use_app();
    return (
        <div class="settings-table-actions">
            <Show when={can_download_zuliprc(state, props.bot)}>
                <SettingsIconButton
                    label={$t({defaultMessage: "Download zuliprc"})}
                    icon={DownloadIcon}
                    on_click={() => {
                        props.run(async () => download_zuliprc(state, account, props.bot));
                    }}
                />
            </Show>
            <Show when={can_generate_integration_url(state, props.bot)}>
                <SettingsIconButton
                    label={$t({
                        defaultMessage: "Generate URL for integration",
                    })}
                    icon={LinkIcon}
                    on_click={() => {
                        props.run(async () => {
                            const api_key = await fetch_api_key(state, account, props.bot.user_id);
                            props.open_dialog({
                                kind: "integration_url",
                                api_key,
                            });
                        });
                    }}
                />
            </Show>
            <Show when={can_manage_bot(state, props.bot)}>
                <SettingsIconButton
                    label={$t({defaultMessage: "Manage bot"})}
                    icon={UserCogIcon}
                    tooltip={
                        props.bot.is_system_bot
                            ? $t({
                                  defaultMessage: "This bot cannot be managed.",
                              })
                            : undefined
                    }
                    disabled={props.bot.is_system_bot}
                    on_click={() => {
                        open_user_profile(props.bot.user_id, "manage");
                    }}
                />
                <Switch>
                    <Match when={props.bot.is_active}>
                        <SettingsIconButton
                            label={$t({
                                defaultMessage: "Deactivate bot",
                            })}
                            icon={UserXIcon}
                            tooltip={
                                props.bot.is_system_bot
                                    ? $t({
                                          defaultMessage: "This bot cannot be deactivated.",
                                      })
                                    : undefined
                            }
                            disabled={props.bot.is_system_bot}
                            intent="danger"
                            on_click={() => {
                                props.open_dialog({
                                    kind: "deactivate",
                                    bot: props.bot,
                                });
                            }}
                        />
                    </Match>
                    <Match when={!props.bot.is_active}>
                        <SettingsIconButton
                            label={$t({
                                defaultMessage: "Reactivate bot",
                            })}
                            icon={UserPlusIcon}
                            intent="success"
                            on_click={() => {
                                props.open_dialog({
                                    kind: "reactivate",
                                    bot: props.bot,
                                });
                            }}
                        />
                    </Match>
                </Switch>
            </Show>
        </div>
    );
}

export function BotRow(props: {
    bot: User;
    // Whether the table has a column for the actions.
    show_actions: boolean;
    run: RunRequest;
    open_dialog: (dialog: BotDialog) => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <tr class={["settings-table-row", {"settings-bot-row-inactive": !props.bot.is_active}]}>
            <td class="settings-table-cell settings-table-cell-truncate settings-bots-name-column">
                <SettingsUserPill user_id={props.bot.user_id} />
                <div class="settings-bots-email-line">{props.bot.email}</div>
            </td>
            <td class="settings-table-cell settings-table-cell-truncate settings-table-cell-muted settings-bots-email-column settings-table-cell-wide-only">
                {props.bot.email}
            </td>
            <td class="settings-table-cell">{role_name(props.bot.role)}</td>
            <td class="settings-table-cell settings-table-cell-truncate settings-bots-owner-column">
                <Show
                    when={bot_owner(state, props.bot)}
                    fallback={$t({defaultMessage: "No owner"})}
                >
                    {(owner) => (
                        <SettingsUserPill user_id={owner().user_id} mark_current_user={false} />
                    )}
                </Show>
            </td>
            <td class="settings-table-cell settings-bots-type-column settings-table-cell-wide-only">
                {bot_type_label(props.bot.bot_type)}
            </td>
            <Show when={props.show_actions}>
                <td class="settings-table-cell settings-table-actions-cell">
                    <BotActions bot={props.bot} run={props.run} open_dialog={props.open_dialog} />
                </td>
            </Show>
        </tr>
    );
}
