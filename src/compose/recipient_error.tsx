import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {use_server_page_url} from "../routing/server_page_url.ts";
import {$t_jsx} from "../t_jsx.tsx";

// What is wrong with the message's recipients, under their field. As
// the web app's cannot_send_direct_message_error, the organization's
// limits on direct messages link to the help center.
export function RecipientError(props: {
    id: string;
    message: string;
    is_dm_permission_error: boolean;
}): JSX.Element {
    const server_page_url = use_server_page_url();
    return (
        <p id={props.id} class="compose-field-hint" role="alert">
            {props.message}
            <Show when={props.is_dm_permission_error}>
                {" "}
                {$t_jsx(
                    {defaultMessage: "<z-link>Learn more.</z-link>"},
                    {
                        "z-link": (chunks) => (
                            <a
                                href={server_page_url("/help/restrict-direct-messages")}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {chunks}
                            </a>
                        ),
                    },
                )}
            </Show>
        </p>
    );
}
