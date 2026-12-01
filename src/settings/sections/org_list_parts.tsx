// Parts shared by the organization's list sections.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {TaggedText} from "../controls/settings_list.tsx";

// An example of the values to enter, as the redesign's card of label
// and code pairs, with an optional sentence above them.
export function ExampleCard(props: {
    heading?: string;
    rows: readonly {label: string; code: string}[];
}): JSX.Element {
    return (
        <div class="org-list-example-card">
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

// A help center page of the organization's server, such as
// "/help/add-a-custom-linkifier".
export function help_center_url(realm_url: string, path: string): string {
    return new URL(path, realm_url).href;
}

// Translated text with one <z-link> tag, linking to a help center
// page.
export function HelpCenterText(props: {text: string; path: string}): JSX.Element {
    const {state} = use_app();
    return (
        <TaggedText
            text={props.text}
            render={(chunk) => (
                <a
                    class="org-list-help-link"
                    href={help_center_url(state.realm.realm_url, props.path)}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {chunk}
                </a>
            )}
        />
    );
}
