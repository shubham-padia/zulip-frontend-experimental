// The dialog that asks a spectator to log in, as zulip/zulip's
// login_to_access.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {rich_t} from "../settings/controls/rich_message.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {use_app} from "../state/app_context.ts";

import type {LoginPrompt} from "./login_prompt.ts";
import {close_login_prompt, login_prompt} from "./login_prompt.ts";

function PromptDialog(props: {prompt: LoginPrompt}): JSX.Element {
    const {state, actions} = use_app();
    const server_page_url = use_server_page_url();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Join {realm_name}"}, {realm_name: state.realm.realm_name})}
            submit_label={$t({defaultMessage: "Log in"})}
            on_submit={async () => {
                const {hash} = props.prompt;
                if (hash !== undefined) {
                    window.history.replaceState(window.history.state, "", hash);
                }
                actions.log_in();
                await Promise.resolve();
            }}
            footer_extra={
                <a
                    class="settings-button settings-button-neutral"
                    href={server_page_url("/register/")}
                >
                    {$t({defaultMessage: "Sign up"})}
                </a>
            }
            on_close={close_login_prompt}
            over_feed
        >
            <Show when={props.prompt.is_private_conversation}>
                <p class="settings-dialog-text">
                    {rich_t(
                        {
                            defaultMessage:
                                "This is not a <z-link>publicly accessible</z-link> conversation.",
                        },
                        {
                            "z-link": (content) => (
                                <a
                                    href={server_page_url("/help/public-access-option")}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {content}
                                </a>
                            ),
                        },
                    )}
                </p>
            </Show>
            <p class="settings-dialog-text">
                {$t({
                    defaultMessage:
                        "You can fully access this community and participate in conversations by creating a Zulip account in this organization.",
                })}
            </p>
        </SettingsDialog>
    );
}

export function LoginPromptDialog(): JSX.Element {
    return (
        <Show when={login_prompt()} keyed>
            {(prompt) => <PromptDialog prompt={prompt} />}
        </Show>
    );
}
