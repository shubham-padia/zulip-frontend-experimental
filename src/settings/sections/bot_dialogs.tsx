// Confirming that a bot is deactivated or reactivated, as zulip/zulip's
// web/src/user_deactivation_ui.ts (Apache-2.0).

import "./personal_lists.css";
import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {reactivate_user} from "../../api/user_profile.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {deactivate_bot} from "../api/bots.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";

export function DeactivateBotDialog(props: {bot: User; on_close: () => void}): JSX.Element {
    const {account} = use_app();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Deactivate {name}?"}, {name: props.bot.full_name})}
            help_url="/help/deactivate-or-reactivate-a-bot"
            submit_label={$t({defaultMessage: "Deactivate"})}
            submit_variant="danger"
            on_close={props.on_close}
            on_submit={async () => deactivate_bot(account, props.bot.user_id)}
        >
            <p class="settings-dialog-text">
                {$t({
                    defaultMessage:
                        "A deactivated bot cannot send messages, access data, or take any other action.",
                })}
            </p>
        </SettingsDialog>
    );
}

// As user_deactivation_ui.confirm_reactivation, for a bot.
export function ReactivateBotDialog(props: {bot: User; on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const owner = (): User | undefined =>
        props.bot.bot_owner_id === null ? undefined : state.users[props.bot.bot_owner_id];
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Reactivate {name}"}, {name: props.bot.full_name})}
            help_url="/help/deactivate-or-reactivate-a-user#reactivating-a-user"
            submit_label={$t({defaultMessage: "Confirm"})}
            on_close={props.on_close}
            on_submit={async () => reactivate_user(account, props.bot.user_id)}
        >
            <p class="settings-dialog-text">
                {$t_jsx(
                    {
                        defaultMessage:
                            "<z-user></z-user> will have the same properties as it did prior to deactivation, including role, owner and channel subscriptions.",
                    },
                    {"z-user": () => <strong>{props.bot.full_name}</strong>},
                )}
            </p>
            <Show when={owner()?.is_active === false && owner()}>
                {(deactivated_owner) => (
                    <p class="settings-dialog-text">
                        {$t_jsx(
                            {
                                defaultMessage:
                                    "Because the original owner of this bot <z-bot-owner></z-bot-owner> is deactivated, you will become the owner for this bot.",
                            },
                            {"z-bot-owner": () => <strong>{deactivated_owner().full_name}</strong>},
                        )}{" "}
                        {$t({
                            defaultMessage:
                                "The bot's API key will be regenerated, so any integrations using it will need to be updated with the new key.",
                        })}
                    </p>
                )}
            </Show>
        </SettingsDialog>
    );
}
