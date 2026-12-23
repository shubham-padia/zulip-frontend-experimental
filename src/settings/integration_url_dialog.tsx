// The "Generate URL for an integration" dialog of an incoming webhook
// bot, as zulip/zulip's integration_url_modal.ts and
// generate_integration_url_modal.hbs (Apache-2.0). The user picks an
// integration, where its notifications go and which of them to send,
// and copies the URL to give the other service.

import "./integration_url_dialog.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {create_copied_state} from "../controls/copied_state.ts";
import {$t} from "../i18n.ts";
import {FormDialog} from "../layout/dialog.tsx";
import {use_app} from "../state/app_context.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";
import type {Channel, IncomingWebhookIntegration} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {strcmp} from "../util.ts";

import type {SettingsDropdownOption} from "./controls/settings_dropdown.tsx";
import {SettingsDropdown} from "./controls/settings_dropdown.tsx";
import {IntegrationEventsField} from "./integration_events_field.tsx";
import {IntegrationOptionField} from "./integration_option_field.tsx";
import type {IntegrationTarget, SlackTopics} from "./integration_url.ts";
import {
    channel_mapping_option_key,
    integration_url,
    integration_url_params,
} from "./integration_url.ts";
import {IntegrationUrlCheckbox} from "./integration_url_checkbox.tsx";

const direct_message_value = "direct_message";
const matching_channel_value = "matching_channel";

function target_value(target: IntegrationTarget): string {
    return target.kind === "channel" ? String(target.channel_id) : target.kind;
}

function parse_target(value: string): IntegrationTarget {
    if (value === direct_message_value) {
        return {kind: "direct_message"};
    }
    if (value === matching_channel_value) {
        return {kind: "matching_channel"};
    }
    return {kind: "channel", channel_id: Number(value)};
}

export function IntegrationUrlDialog(props: {
    // The incoming webhook bot's API key, which the URL carries.
    api_key: string;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    const ids = {
        integration: createUniqueId(),
        target: createUniqueId(),
        slack_topics: createUniqueId(),
        topic: createUniqueId(),
    };
    const [integration_name, set_integration_name] = createSignal("");
    const [target, set_target] = createSignal<IntegrationTarget>({kind: "direct_message"});
    const [single_topic, set_single_topic] = createSignal(false);
    const [slack_topics, set_slack_topics] = createSignal<SlackTopics>(undefined);
    const [topic, set_topic] = createSignal("");
    const [option_values, set_option_values] = createSignal<Record<string, boolean | string>>({});
    const [all_branches, set_all_branches] = createSignal(true);
    const [branches, set_branches] = createSignal<string[]>([]);
    const [filter_events, set_filter_events] = createSignal(false);
    const [selected_events, set_selected_events] = createSignal<string[]>([]);
    const {copied, copy} = create_copied_state();
    let topic_input: HTMLInputElement | undefined;

    const integration_options = createMemo((): SettingsDropdownOption<string>[] =>
        state.incoming_webhook_integrations
            .map((item) => ({value: item.name, name: item.display_name}))
            .toSorted((a, b) => strcmp(a.name, b.name)),
    );
    const integration = (): IncomingWebhookIntegration | undefined =>
        state.incoming_webhook_integrations.find((item) => item.name === integration_name());
    const is_slack = (): boolean => integration_name() === "slack";
    const has_option = (key: string): boolean =>
        integration()?.url_options.some((option) => option.key === key) === true;
    // As in the web app, only channels the user may post in.
    const channels = createMemo((): Channel[] =>
        Object.values(state.channels)
            .filter((channel) => can_post_messages_in_channel(state, channel))
            .toSorted((a, b) => strcmp(a.name, b.name)),
    );
    const target_options = (): SettingsDropdownOption<string>[] => [
        {value: direct_message_value, name: $t({defaultMessage: "Direct message to me"})},
        ...(has_option(channel_mapping_option_key)
            ? [
                  {
                      value: matching_channel_value,
                      name: $t({defaultMessage: "Matching Zulip channel"}),
                  },
              ]
            : []),
        ...channels().map((channel) => ({
            value: String(channel.stream_id),
            name: channel.name,
            channel,
        })),
    ];
    const slack_topics_options = (): SettingsDropdownOption<Exclude<SlackTopics, undefined>>[] => [
        {
            value: "map_topics_to_slack_channels",
            name: $t({defaultMessage: "Topics named after Slack channels"}),
        },
        {
            value: "send_all_to_a_topic",
            name: $t({defaultMessage: "Send all notifications to a single topic"}),
        },
    ];
    const to_channel = (): boolean => target().kind === "channel";
    const shows_topic = (): boolean =>
        target().kind === "matching_channel" ||
        (to_channel() && (is_slack() ? slack_topics() === "send_all_to_a_topic" : single_topic()));

    // As the web app: a direct message may go to the empty topic; a
    // matching channel is known only when a notification comes.
    const empty_topic_allowed = (): boolean => {
        const current = target();
        if (current.kind === "direct_message") {
            return true;
        }
        if (current.kind === "matching_channel") {
            return false;
        }
        return can_use_empty_topic(state, state.channels[current.channel_id]);
    };

    const choices = (): Parameters<typeof integration_url>[2] | undefined => {
        const chosen = integration();
        if (chosen === undefined) {
            return undefined;
        }
        return {
            integration: chosen,
            target: target(),
            single_topic: single_topic(),
            slack_topics: slack_topics(),
            topic: topic(),
            only_events: filter_events() ? selected_events() : undefined,
            option_values: option_values(),
            branches: all_branches() ? undefined : branches(),
        };
    };
    const url = (): string | undefined => {
        const current = choices();
        return current === undefined
            ? undefined
            : integration_url(state.realm.realm_url, props.api_key, current);
    };
    // Integrations name the topic themselves unless the URL overrides
    // it, so only a blank override can name a disallowed topic.
    const can_copy = (): boolean => {
        const current = choices();
        if (current === undefined) {
            return false;
        }
        if (filter_events() && selected_events().length === 0) {
            return false;
        }
        const topic_param = integration_url_params(props.api_key, current).get("topic");
        return topic_param?.trim() !== "" || empty_topic_allowed();
    };

    function choose_integration(name: string): void {
        set_integration_name(name);
        set_target({kind: "direct_message"});
        set_single_topic(false);
        set_slack_topics(undefined);
        set_topic("");
        set_all_branches(true);
        set_branches([]);
        set_filter_events(false);
        set_selected_events([]);
        const values: Record<string, boolean | string> = {};
        const url_options = integration()?.url_options ?? [];
        for (const option of url_options) {
            if (option.input_type === "checkbox_enabled") {
                values[option.key] = true;
            }
        }
        set_option_values(values);
    }

    function choose_target(value: string): void {
        const next = parse_target(value);
        set_target(next);
        if (next.kind !== "channel") {
            set_single_topic(next.kind === "matching_channel");
            set_slack_topics(next.kind === "matching_channel" ? "send_all_to_a_topic" : undefined);
            set_topic("");
        }
    }

    async function copy_url(): Promise<void> {
        const text = url();
        if (text === undefined) {
            return;
        }
        try {
            await copy(text);
        } catch {
            // The URL stays on screen to copy by hand.
        }
    }

    return (
        <FormDialog
            class="integration-url-dialog"
            title={$t({defaultMessage: "Generate URL for an integration"})}
            submit_label={
                copied() ? $t({defaultMessage: "Copied!"}) : $t({defaultMessage: "Copy URL"})
            }
            submit_disabled={!can_copy()}
            on_submit={copy_url}
            keep_open
            cancel_label={$t({defaultMessage: "Close"})}
            on_key_down={(event) => {
                // Esc closes the dialog, not what is behind it.
                if (event.key === "Escape") {
                    event.stopPropagation();
                }
            }}
            on_close={props.on_close}
        >
            <div class="integration-url-content">
                <label class="integration-url-label" for={ids.integration}>
                    {$t({defaultMessage: "Integration"})}
                </label>
                <SettingsDropdown
                    id={ids.integration}
                    class="integration-url-dropdown"
                    value={integration_name()}
                    options={integration_options()}
                    text_if_value_not_in_options={$t({
                        defaultMessage: "Select an integration",
                    })}
                    on_change={choose_integration}
                />

                <label class="integration-url-label" for={ids.target}>
                    {$t({defaultMessage: "Where to send notifications"})}
                </label>
                <SettingsDropdown
                    id={ids.target}
                    class="integration-url-dropdown"
                    value={target_value(target())}
                    options={target_options()}
                    disabled={integration() === undefined}
                    on_change={choose_target}
                />

                <Show
                    when={is_slack()}
                    fallback={
                        <IntegrationUrlCheckbox
                            label={$t({defaultMessage: "Send all notifications to a single topic"})}
                            checked={single_topic()}
                            disabled={!to_channel()}
                            on_change={(checked) => {
                                set_single_topic(checked);
                                if (checked) {
                                    queueMicrotask(() => topic_input?.focus());
                                }
                            }}
                        />
                    }
                >
                    <label class="integration-url-label" for={ids.slack_topics}>
                        {$t({defaultMessage: "Topics to use"})}
                    </label>
                    <SettingsDropdown<Exclude<SlackTopics, undefined>>
                        id={ids.slack_topics}
                        class="integration-url-dropdown"
                        value={slack_topics()}
                        options={slack_topics_options()}
                        disabled={!to_channel()}
                        text_if_value_not_in_options={$t({
                            defaultMessage: "Select notification topics",
                        })}
                        on_change={(value) => {
                            set_slack_topics(value);
                            if (value === "send_all_to_a_topic") {
                                queueMicrotask(() => topic_input?.focus());
                            }
                        }}
                    />
                </Show>

                <Show when={shows_topic()}>
                    <label class="integration-url-label" for={ids.topic}>
                        {$t({defaultMessage: "Topic"})}
                    </label>
                    <input
                        ref={(element) => {
                            topic_input = element;
                        }}
                        id={ids.topic}
                        type="text"
                        class="field-input"
                        maxlength={state.realm.max_topic_length}
                        placeholder={
                            empty_topic_allowed()
                                ? get_final_topic_display_name("", state.realm)
                                : undefined
                        }
                        value={topic()}
                        onInput={(event) => {
                            set_topic(event.currentTarget.value);
                        }}
                    />
                </Show>

                <For each={integration()?.url_options ?? []}>
                    {(option) => (
                        <Show when={option.key !== channel_mapping_option_key}>
                            <IntegrationOptionField
                                option={option}
                                value={option_values()[option.key]}
                                on_change={(value) => {
                                    set_option_values((values) => ({
                                        ...values,
                                        [option.key]: value,
                                    }));
                                }}
                                branches={branches()}
                                on_branches_change={set_branches}
                                all_branches={all_branches()}
                                on_all_branches_change={set_all_branches}
                            />
                        </Show>
                    )}
                </For>

                <Show when={integration()?.all_event_types}>
                    {(events) => (
                        <IntegrationEventsField
                            events={events()}
                            is_filtering={filter_events()}
                            on_filtering_change={set_filter_events}
                            selected={selected_events()}
                            on_select={set_selected_events}
                        />
                    )}
                </Show>

                <hr class="integration-url-divider" />
                <p class="integration-url-label">
                    {$t({defaultMessage: "URL for your integration"})}
                </p>
                <p class="integration-url-result" aria-live="polite">
                    {url() ?? $t({defaultMessage: "Integration URL will appear here."})}
                </p>
            </div>
        </FormDialog>
    );
}
