// The title row above a settings table, with its filters at the
// right, as zulip/zulip's settings_panel_list_header (Apache-2.0).

import "./settings_list_header.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {HelpLink} from "../../controls/help_link.tsx";

export function SettingsListHeader(props: {
    title: string;
    help_url?: string | undefined;
    // Filters and buttons, at the right.
    children?: JSX.Element;
}): JSX.Element {
    return (
        <div class="settings-list-header">
            <h2 class="settings-list-title">
                {props.title}
                <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
            </h2>
            <Show when={props.children}>
                <div class="settings-list-header-controls">{props.children}</div>
            </Show>
        </div>
    );
}
