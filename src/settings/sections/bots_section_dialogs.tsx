// The dialogs that the bots sections open, one at a time.

import type {JSX} from "@solidjs/web";
import {Match, Switch} from "solid-js";

import type {User} from "../../state/types.ts";
import {IntegrationUrlDialog} from "../integration_url_dialog.tsx";

import {AddBotDialog} from "./add_bot_dialog.tsx";
import {DeactivateBotDialog, ReactivateBotDialog} from "./bot_dialogs.tsx";

export type BotDialog =
    | {kind: "add"}
    | {kind: "integration_url"; api_key: string}
    | {kind: "deactivate"; bot: User}
    | {kind: "reactivate"; bot: User};

export function BotDialogs(props: {
    dialog: BotDialog;
    bot_types: number[];
    on_close: () => void;
}): JSX.Element {
    return (
        <Switch>
            <Match when={props.dialog.kind === "add"}>
                <AddBotDialog bot_types={props.bot_types} on_close={props.on_close} />
            </Match>
            <Match when={props.dialog.kind === "deactivate" && props.dialog}>
                {(deactivate) => (
                    <DeactivateBotDialog bot={deactivate().bot} on_close={props.on_close} />
                )}
            </Match>
            <Match when={props.dialog.kind === "integration_url" && props.dialog}>
                {(integration_url) => (
                    <IntegrationUrlDialog
                        api_key={integration_url().api_key}
                        on_close={props.on_close}
                    />
                )}
            </Match>
            <Match when={props.dialog.kind === "reactivate" && props.dialog}>
                {(reactivate) => (
                    <ReactivateBotDialog bot={reactivate().bot} on_close={props.on_close} />
                )}
            </Match>
        </Switch>
    );
}
