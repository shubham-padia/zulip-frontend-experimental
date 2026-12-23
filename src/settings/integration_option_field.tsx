// An option of an integration that its URL carries: a checkbox, a text or
// the branches to send notifications for.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import type {IncomingWebhookIntegration} from "../state/types.ts";

import {BranchPills} from "./integration_branch_pills.tsx";
import {branches_option_key, is_checkbox_option} from "./integration_url.ts";
import {IntegrationUrlCheckbox} from "./integration_url_checkbox.tsx";

export function IntegrationOptionField(props: {
    option: IncomingWebhookIntegration["url_options"][number];
    value: boolean | string | undefined;
    on_change: (value: boolean | string) => void;
    branches: string[];
    on_branches_change: (branches: string[]) => void;
    all_branches: boolean;
    on_all_branches_change: (all_branches: boolean) => void;
}): JSX.Element {
    const branches_id = createUniqueId();
    return (
        <Switch>
            <Match when={props.option.key === branches_option_key}>
                <IntegrationUrlCheckbox
                    label={$t({defaultMessage: "Send notifications for all branches"})}
                    checked={props.all_branches}
                    on_change={(checked) => {
                        props.on_all_branches_change(checked);
                        // As the web app, filtering starts with "main".
                        if (!checked && props.branches.length === 0) {
                            props.on_branches_change(["main"]);
                        }
                    }}
                />
                <Show when={!props.all_branches}>
                    <label class="integration-url-label" for={branches_id}>
                        {$t({
                            defaultMessage: "Which branches should notifications be sent for?",
                        })}
                    </label>
                    <BranchPills
                        input_id={branches_id}
                        branches={props.branches}
                        on_change={props.on_branches_change}
                    />
                </Show>
            </Match>
            <Match when={is_checkbox_option(props.option.input_type)}>
                <IntegrationUrlCheckbox
                    label={props.option.label}
                    checked={props.value === true}
                    on_change={props.on_change}
                />
            </Match>
            <Match when={props.option.input_type === "text"}>
                <label class="integration-url-label">
                    {props.option.label}
                    <input
                        type="text"
                        class="field-input"
                        value={String(props.value ?? "")}
                        onInput={(event) => {
                            props.on_change(event.currentTarget.value);
                        }}
                    />
                </label>
            </Match>
        </Switch>
    );
}
