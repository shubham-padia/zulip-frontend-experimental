// The parts of the navbar title that narrows and the other views
// share, as zulip/zulip's message_view_header.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {HelpIcon} from "../icons.tsx";
import {use_server_page_url} from "../routing/server_page_url.ts";

import "./narrow_title.css";

// What a view shows, with a link to the help center's page about it.
export function TitleDescription(props: {
    description: string;
    help_path?: string | undefined;
}): JSX.Element {
    const server_page_url = use_server_page_url();
    return (
        <p class="narrow-title-description narrow-title-view-description">
            <span class="narrow-title-description-text">{props.description}</span>
            <Show when={props.help_path}>
                {(help_path) => (
                    <a
                        class="narrow-title-help-link"
                        href={server_page_url(help_path())}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={$t({defaultMessage: "Learn more"})}
                        data-tooltip={$t({defaultMessage: "Learn more"})}
                    >
                        <HelpIcon class="narrow-title-help-icon" />
                    </a>
                )}
            </Show>
        </p>
    );
}
