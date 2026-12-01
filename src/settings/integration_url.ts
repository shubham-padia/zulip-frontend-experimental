// The URL an incoming webhook integration posts to, as zulip/zulip's
// integration_url_modal.ts update_url builds it (Apache-2.0). See
// https://zulip.com/help/generate-integration-url.

import type {IncomingWebhookIntegration} from "../state/types.ts";

// Where the integration's notifications go: a direct message to the
// bot's owner, a channel, or, for integrations with the "mapping"
// option, the Zulip channel named like the other service's channel.
export type IntegrationTarget =
    {kind: "direct_message"} | {kind: "channel"; channel_id: number} | {kind: "matching_channel"};

// Slack's choice of topics, in place of the single-topic checkbox.
export type SlackTopics = "map_topics_to_slack_channels" | "send_all_to_a_topic" | undefined;

export type IntegrationUrlChoices = {
    integration: IncomingWebhookIntegration;
    target: IntegrationTarget;
    // Whether every notification goes to the topic below, which
    // the integration otherwise names itself.
    single_topic: boolean;
    slack_topics: SlackTopics;
    topic: string;
    // The events to send notifications for, or undefined for all.
    only_events: string[] | undefined;
    // The values of the integration's url_options, by key: whether a
    // checkbox is checked, or a text field's text.
    option_values: Record<string, boolean | string>;
    // The branches to send notifications for, or undefined for all.
    branches: string[] | undefined;
};

export const branches_option_key = "branches";
export const channel_mapping_option_key = "mapping";

export function is_checkbox_option(input_type: string): boolean {
    return input_type === "checkbox" || input_type === "checkbox_enabled";
}

export function integration_url_params(
    api_key: string,
    choices: IntegrationUrlChoices,
): URLSearchParams {
    const {integration, target} = choices;
    const params = new URLSearchParams({api_key});
    if (target.kind === "channel") {
        params.set("stream", String(target.channel_id));
        if (integration.name === "slack") {
            if (choices.slack_topics === "map_topics_to_slack_channels") {
                params.set("channels_map_to_topics", "1");
            } else if (choices.slack_topics === "send_all_to_a_topic") {
                params.set("topic", choices.topic);
            }
        } else if (choices.single_topic) {
            params.set("topic", choices.topic);
        }
    }
    if (choices.only_events !== undefined && choices.only_events.length > 0) {
        params.set("only_events", JSON.stringify(choices.only_events));
    }
    for (const option of integration.url_options) {
        const value = choices.option_values[option.key];
        if (option.key === channel_mapping_option_key) {
            if (target.kind === "matching_channel") {
                params.set(channel_mapping_option_key, "channels");
                params.set("topic", choices.topic);
            }
        } else if (option.key === branches_option_key) {
            const branches = choices.branches?.join(",");
            if (branches !== undefined && branches !== "") {
                params.set(branches_option_key, branches);
            }
        } else if (is_checkbox_option(option.input_type)) {
            if (value === true) {
                params.set(option.key, "true");
            } else if (option.input_type === "checkbox_enabled") {
                params.set(option.key, "false");
            }
        } else if (option.input_type === "text" && typeof value === "string" && value !== "") {
            params.set(option.key, value);
        }
    }
    return params;
}

export function integration_url(
    realm_url: string,
    api_key: string,
    choices: IntegrationUrlChoices,
): string {
    const params = integration_url_params(api_key, choices);
    return `${realm_url}/api/v1/external/${choices.integration.name}?${params.toString()}`;
}
