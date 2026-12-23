// Parts shared by the organization's list sections.

import "../../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../../i18n.ts";
import {use_server_page_url} from "../../routing/server_page_url.ts";
import {TaggedText} from "../controls/settings_list.tsx";

// An example of the values to enter, as a card of label
// and code pairs, with an optional sentence above them.
export function ExampleCard(props: {
    heading?: string;
    rows: readonly {label: string; code: string}[];
    class?: string;
}): JSX.Element {
    return (
        <div class={["org-list-example-card", props.class]}>
            <Show when={props.heading}>
                {(heading) => <p class="org-list-example-heading">{heading()}</p>}
            </Show>
            <dl class="org-list-example-rows">
                <For each={props.rows}>
                    {(row) => (
                        <div class="org-list-example-row">
                            <dt class="org-list-example-label">
                                {$t({defaultMessage: "{label}:"}, {label: row.label})}
                            </dt>
                            <dd class="org-list-example-value">
                                <code class="org-list-code">{row.code}</code>
                            </dd>
                        </div>
                    )}
                </For>
            </dl>
        </div>
    );
}

// Translated text with one <z-link> tag, linking to a help center
// page.
export function HelpCenterText(props: {text: string; path: string}): JSX.Element {
    const server_page_url = use_server_page_url();
    return (
        <TaggedText
            text={props.text}
            render={(chunk) => (
                <a
                    class="text-link"
                    href={server_page_url(props.path)}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {chunk}
                </a>
            )}
        />
    );
}
