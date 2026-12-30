// What stands above a settings table, as zulip/zulip's
// settings_panel_list_header (Apache-2.0): its title, and a row with the
// filter, which takes the room that the other controls leave.

import "./settings_list_header.css";

import type {JSX} from "@solidjs/web";
import {Show, useContext} from "solid-js";

import {HelpLink} from "../../controls/help_link.tsx";
import {PlusIcon} from "../../icons.tsx";
import {SectionPageContext} from "../section_page.ts";
import {SettingsButton} from "../settings_controls.tsx";

export function SettingsListHeader(props: {
    // Undefined where tabs beside the filters name the list. Left out
    // where the page has the same title.
    title: string | undefined;
    help_url?: string | undefined;
    // The filter, and after it what else filters and sorts the list, and
    // the button that adds to it.
    children?: JSX.Element;
}): JSX.Element {
    const page = useContext(SectionPageContext);
    const title = (): string | undefined => (props.title === page?.title ? undefined : props.title);
    // Without a title, it is for its controls alone.
    const has_controls = (): boolean => "children" in props;
    return (
        <Show when={title() !== undefined || has_controls()}>
            <div class="settings-list-header">
                <Show when={title()}>
                    {(text) => (
                        <h2 class="settings-list-title">
                            {text()}
                            <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                        </h2>
                    )}
                </Show>
                <Show when={has_controls()}>
                    <div class="settings-list-header-controls">{props.children}</div>
                </Show>
            </div>
        </Show>
    );
}

// The button in the title row that adds to the list.
export function SettingsAddButton(props: {text: string; on_click: () => void}): JSX.Element {
    return (
        <SettingsButton
            class="settings-add-button"
            variant="quiet"
            icon={<PlusIcon class="settings-button-icon" />}
            on_click={props.on_click}
        >
            {props.text}
        </SettingsButton>
    );
}
