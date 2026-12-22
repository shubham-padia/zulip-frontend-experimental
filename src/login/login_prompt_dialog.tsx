// The dialog that asks a spectator to log in, as zulip/zulip's
// login_to_access.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {ButtonLink} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {FormDialog} from "../layout/dialog.tsx";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {rich_t} from "../settings/controls/rich_message.tsx";
import {use_app} from "../state/app_context.ts";

import type {LoginPrompt} from "./login_prompt.ts";
import {close_login_prompt, login_prompt} from "./login_prompt.ts";

function PromptDialog(props: {prompt: LoginPrompt}): JSX.Element {
    const {state, actions} = use_app();
    const server_page_url = use_server_page_url();
    return (
        <FormDialog
            title={$t({defaultMessage: "Join {realm_name}"}, {realm_name: state.realm.realm_name})}
            submit_label={$t({defaultMessage: "Log in"})}
            on_submit={() => {
                const {hash} = props.prompt;
                if (hash !== undefined) {
                    window.history.replaceState(window.history.state, "", hash);
                }
                actions.log_in();
            }}
            footer_extra={
                <ButtonLink variant="secondary" size="small" href={server_page_url("/register/")}>
                    {$t({defaultMessage: "Sign up"})}
                </ButtonLink>
            }
            on_close={close_login_prompt}
        >
            <Show when={props.prompt.is_private_conversation}>
                <p>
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
            <p>
                {$t({
                    defaultMessage:
                        "You can fully access this community and participate in conversations by creating a Zulip account in this organization.",
                })}
            </p>
        </FormDialog>
    );
}

export function LoginPromptDialog(): JSX.Element {
    return (
        <Show when={login_prompt()} keyed>
            {(prompt) => <PromptDialog prompt={prompt} />}
        </Show>
    );
}
