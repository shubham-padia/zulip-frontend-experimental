// Which of an integration's events its URL lets through.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {strcmp} from "../util.ts";

import {IntegrationUrlCheckbox} from "./integration_url_checkbox.tsx";

export function IntegrationEventsField(props: {
    // Every event that the integration can send.
    events: string[];
    is_filtering: boolean;
    on_filtering_change: (is_filtering: boolean) => void;
    selected: string[];
    on_select: (selected: string[]) => void;
}): JSX.Element {
    return (
        <>
            <IntegrationUrlCheckbox
                label={$t({defaultMessage: "Filter events that will trigger notifications?"})}
                checked={props.is_filtering}
                on_change={(checked) => {
                    props.on_filtering_change(checked);
                    if (checked) {
                        props.on_select([...props.events]);
                    }
                }}
            />
            <Show when={props.is_filtering}>
                <fieldset class="integration-url-events">
                    <legend class="integration-url-label">
                        {$t({defaultMessage: "Events to include:"})}
                    </legend>
                    <div class="integration-url-event-buttons">
                        <Button
                            variant="secondary"
                            size="small"
                            onClick={() => {
                                props.on_select([...props.events]);
                            }}
                        >
                            {$t({defaultMessage: "Check all"})}
                        </Button>
                        <Button
                            variant="secondary"
                            size="small"
                            onClick={() => {
                                props.on_select([]);
                            }}
                        >
                            {$t({defaultMessage: "Uncheck all"})}
                        </Button>
                    </div>
                    <For each={props.events.toSorted(strcmp)}>
                        {(event_type) => (
                            <IntegrationUrlCheckbox
                                class="integration-url-event"
                                label={event_type}
                                checked={props.selected.includes(event_type)}
                                on_change={(checked) => {
                                    props.on_select(
                                        checked
                                            ? [...props.selected, event_type]
                                            : props.selected.filter((name) => name !== event_type),
                                    );
                                }}
                            />
                        )}
                    </For>
                </fieldset>
            </Show>
        </>
    );
}
