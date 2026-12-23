// The title row above a settings table, with its filters at the
// right, as zulip/zulip's settings_panel_list_header (Apache-2.0).

import "./settings_list_header.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {HelpLink} from "../../controls/help_link.tsx";
import {PlusIcon} from "../../icons.tsx";
import {SettingsButton} from "../settings_controls.tsx";

export function SettingsListHeader(props: {
    // Undefined where tabs beside the filters name the list.
    title: string | undefined;
    help_url?: string | undefined;
    // Filters and buttons, at the right.
    children?: JSX.Element;
}): JSX.Element {
    return (
        <div class="settings-list-header">
            <Show when={props.title}>
                {(title) => (
                    <h2 class="settings-list-title">
                        {title()}
                        <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                    </h2>
                )}
            </Show>
            <Show when={props.children}>
                <div class="settings-list-header-controls">{props.children}</div>
            </Show>
        </div>
    );
}

// The button in the title row that adds to the list.
export function SettingsAddButton(props: {text: string; on_click: () => void}): JSX.Element {
    return (
        <SettingsButton
            variant="quiet"
            icon={<PlusIcon class="settings-button-icon" />}
            on_click={props.on_click}
        >
            {props.text}
        </SettingsButton>
    );
}
