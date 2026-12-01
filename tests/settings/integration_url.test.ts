import {describe, expect, it} from "vitest";

import type {IntegrationUrlChoices} from "../../src/settings/integration_url.ts";
import {integration_url, integration_url_params} from "../../src/settings/integration_url.ts";
import type {IncomingWebhookIntegration} from "../../src/state/types.ts";

const github: IncomingWebhookIntegration = {
    name: "github",
    display_name: "GitHub",
    all_event_types: ["push", "issues"],
    url_options: [
        {key: "branches", label: "Branches", input_type: "text"},
        {key: "ignore_private_repositories", label: "Exclude private", input_type: "checkbox"},
        {key: "include_bots", label: "Include bots", input_type: "checkbox_enabled"},
        {key: "prefix", label: "Prefix", input_type: "text"},
        {key: "other", label: "Other", input_type: "unknown"},
    ],
};

function choices(fields: Partial<IntegrationUrlChoices> = {}): IntegrationUrlChoices {
    return {
        integration: github,
        target: {kind: "direct_message"},
        single_topic: false,
        slack_topics: undefined,
        topic: "",
        only_events: undefined,
        option_values: {},
        branches: undefined,
        ...fields,
    };
}

function params(fields: Partial<IntegrationUrlChoices> = {}): Record<string, string> {
    return Object.fromEntries(integration_url_params("KEY", choices(fields)));
}

describe("integration_url", () => {
    it("sends a direct message by default", () => {
        expect(integration_url("https://chat.example.com", "KEY", choices())).toBe(
            "https://chat.example.com/api/v1/external/github?api_key=KEY&include_bots=false",
        );
    });

    it("sends to a channel, with a single topic only when asked", () => {
        expect(params({target: {kind: "channel", channel_id: 9}, topic: "x"})).toEqual({
            api_key: "KEY",
            stream: "9",
            include_bots: "false",
        });
        expect(
            params({target: {kind: "channel", channel_id: 9}, single_topic: true, topic: "CI"}),
        ).toMatchObject({stream: "9", topic: "CI"});
        // A direct message has no topic.
        expect(params({single_topic: true, topic: "CI"})).not.toHaveProperty("topic");
    });

    it("adds the events, branches and options", () => {
        expect(
            params({
                only_events: ["push"],
                branches: ["main", "dev"],
                option_values: {
                    ignore_private_repositories: true,
                    include_bots: true,
                    prefix: "[ci]",
                    other: "x",
                },
            }),
        ).toEqual({
            api_key: "KEY",
            only_events: '["push"]',
            branches: "main,dev",
            ignore_private_repositories: "true",
            include_bots: "true",
            prefix: "[ci]",
        });
        expect(params({only_events: [], branches: []})).toEqual({
            api_key: "KEY",
            include_bots: "false",
        });
    });

    it("maps to the matching channel for integrations that can", () => {
        const mapped: IncomingWebhookIntegration = {
            name: "slack",
            display_name: "Slack",
            all_event_types: null,
            url_options: [{key: "mapping", label: "", input_type: "text"}],
        };
        expect(
            params({integration: mapped, target: {kind: "matching_channel"}, topic: "general"}),
        ).toEqual({api_key: "KEY", mapping: "channels", topic: "general"});
    });

    it("uses Slack's choice of topics", () => {
        const slack: IncomingWebhookIntegration = {
            name: "slack",
            display_name: "Slack",
            all_event_types: null,
            url_options: [],
        };
        const channel = {kind: "channel", channel_id: 9} as const;
        expect(
            params({
                integration: slack,
                target: channel,
                slack_topics: "map_topics_to_slack_channels",
            }),
        ).toEqual({api_key: "KEY", stream: "9", channels_map_to_topics: "1"});
        expect(
            params({
                integration: slack,
                target: channel,
                slack_topics: "send_all_to_a_topic",
                topic: "Slack",
                // Slack ignores the checkbox.
                single_topic: false,
            }),
        ).toEqual({api_key: "KEY", stream: "9", topic: "Slack"});
    });
});
