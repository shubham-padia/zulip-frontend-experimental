// The "Generate URL for an integration" dialog of an incoming webhook
// bot, as zulip/zulip's integration_url_modal.ts and
// generate_integration_url_modal.hbs (Apache-2.0). The user picks an
// integration, where its notifications go and which of them to send,
// and copies the URL to give the other service.

import "./integration_url_dialog.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import {can_use_empty_topic} from "../compose/compose_validate.ts";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {Channel, IncomingWebhookIntegration} from "../state/types.ts";

import type {IntegrationTarget, SlackTopics} from "./integration_url.ts";
import {
    branches_option_key,
    channel_mapping_option_key,
    integration_url,
    integration_url_params,
    is_checkbox_option,
} from "./integration_url.ts";

const direct_message_value = "direct_message";
const matching_channel_value = "matching_channel";

function target_value(target: IntegrationTarget): string {
    return target.kind === "channel" ? String(target.channel_id) : target.kind;
}

function parse_target(value: string): IntegrationTarget {
    if (value === direct_message_value || value === "") {
        return {kind: "direct_message"};
    }
    if (value === matching_channel_value) {
        return {kind: "matching_channel"};
    }
    return {kind: "channel", channel_id: Number(value)};
}

// The branch names of a pill field, as the web app's branch pills.
function BranchPills(props: {
    branches: string[];
    on_change: (branches: string[]) => void;
    input_id: string;
}): JSX.Element {
    const [text, set_text] = createSignal("");

    const add = (): void => {
        const names = text()
            .split(",")
            .map((name) => name.trim())
            .filter((name) => name !== "" && !props.branches.includes(name));
        set_text("");
        if (names.length > 0) {
            props.on_change([...props.branches, ...names]);
        }
    };

    return (
        <div class="integration-url-pills">
            <For each={props.branches}>
                {(branch) => (
                    <span class="integration-url-pill">
                        <span class="integration-url-pill-name">{branch}</span>
                        <button
                            type="button"
                            class="integration-url-pill-remove"
                            aria-label={$t({defaultMessage: "Remove {branch}"}, {branch})}
                            onClick={() => {
                                props.on_change(props.branches.filter((name) => name !== branch));
                            }}
                        >
                            <CloseIcon class="integration-url-pill-remove-icon" />
                        </button>
                    </span>
                )}
            </For>
            <input
                id={props.input_id}
                type="text"
                class="integration-url-pill-input"
                value={text()}
                autocomplete="off"
                onInput={(event) => {
                    set_text(event.currentTarget.value);
                    if (event.currentTarget.value.includes(",")) {
                        add();
                    }
                }}
                onKeyDown={(event) => {
                    if (event.key === "Enter") {
                        event.preventDefault();
                        add();
                    } else if (event.key === "Backspace" && text() === "") {
                        props.on_change(props.branches.slice(0, -1));
                    }
                }}
                onBlur={add}
            />
        </div>
    );
}

export function IntegrationUrlDialog(props: {
    // The incoming webhook bot's API key, which the URL carries.
    api_key: string;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    const title_id = createUniqueId();
    const ids = {
        integration: createUniqueId(),
        target: createUniqueId(),
        single_topic: createUniqueId(),
        slack_topics: createUniqueId(),
        topic: createUniqueId(),
        all_branches: createUniqueId(),
        branches: createUniqueId(),
        filter_events: createUniqueId(),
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
    const [copied, set_copied] = createSignal(false);
    let dialog: HTMLDialogElement | undefined;
    let integration_select: HTMLSelectElement | undefined;
    let topic_input: HTMLInputElement | undefined;

    const integrations = createMemo(() =>
        state.incoming_webhook_integrations.toSorted((a, b) =>
            a.display_name.localeCompare(b.display_name),
        ),
    );
    const integration = (): IncomingWebhookIntegration | undefined =>
        state.incoming_webhook_integrations.find((item) => item.name === integration_name());
    const is_slack = (): boolean => integration_name() === "slack";
    const has_option = (key: string): boolean =>
        integration()?.url_options.some((option) => option.key === key) === true;
    const channels = createMemo((): Channel[] =>
        Object.values(state.channels).toSorted((a, b) => a.name.localeCompare(b.name)),
    );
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
        return can_use_empty_topic(state.channels[current.channel_id], state.realm);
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

    async function copy(): Promise<void> {
        const text = url();
        if (text === undefined) {
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            set_copied(true);
            setTimeout(() => {
                set_copied(false);
            }, 1000);
        } catch {
            // The URL stays on screen to copy by hand.
        }
    }

    onSettled(() => {
        dialog?.showModal();
        integration_select?.focus();
        return () => {
            dialog?.close();
        };
    });

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="integration-url-dialog"
            aria-labelledby={title_id}
            onCancel={(event) => {
                event.preventDefault();
                props.on_close();
            }}
            onKeyDown={(event) => {
                // Esc closes the dialog, not what is behind it.
                if (event.key === "Escape") {
                    event.stopPropagation();
                }
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    props.on_close();
                }
            }}
        >
            <form
                class="integration-url-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (can_copy()) {
                        void copy();
                    }
                }}
            >
                <h2 id={title_id} class="integration-url-title">
                    {$t({defaultMessage: "Generate URL for an integration"})}
                </h2>
                <div class="integration-url-content">
                    <label class="integration-url-label" for={ids.integration}>
                        {$t({defaultMessage: "Integration"})}
                    </label>
                    <select
                        ref={(element) => {
                            integration_select = element;
                        }}
                        id={ids.integration}
                        class="integration-url-input"
                        onChange={(event) => {
                            choose_integration(event.currentTarget.value);
                        }}
                    >
                        <option value="" selected={integration_name() === ""} disabled>
                            {$t({defaultMessage: "Select an integration"})}
                        </option>
                        <For each={integrations()}>
                            {(item) => (
                                <option
                                    value={item.name}
                                    selected={item.name === integration_name()}
                                >
                                    {item.display_name}
                                </option>
                            )}
                        </For>
                    </select>

                    <label class="integration-url-label" for={ids.target}>
                        {$t({defaultMessage: "Where to send notifications"})}
                    </label>
                    <select
                        id={ids.target}
                        class="integration-url-input"
                        disabled={integration() === undefined}
                        onChange={(event) => {
                            choose_target(event.currentTarget.value);
                        }}
                    >
                        <option
                            value={direct_message_value}
                            selected={target().kind === "direct_message"}
                        >
                            {$t({defaultMessage: "Direct message to me"})}
                        </option>
                        <Show when={has_option(channel_mapping_option_key)}>
                            <option
                                value={matching_channel_value}
                                selected={target().kind === "matching_channel"}
                            >
                                {$t({defaultMessage: "Matching Zulip channel"})}
                            </option>
                        </Show>
                        <For each={channels()}>
                            {(channel) => (
                                <option
                                    value={channel.stream_id}
                                    selected={target_value(target()) === String(channel.stream_id)}
                                >
                                    {`#${channel.name}`}
                                </option>
                            )}
                        </For>
                    </select>

                    <Show
                        when={is_slack()}
                        fallback={
                            <label class="integration-url-checkbox">
                                <input
                                    id={ids.single_topic}
                                    type="checkbox"
                                    checked={single_topic()}
                                    disabled={!to_channel()}
                                    onChange={(event) => {
                                        set_single_topic(event.currentTarget.checked);
                                        if (event.currentTarget.checked) {
                                            queueMicrotask(() => topic_input?.focus());
                                        }
                                    }}
                                />
                                {$t({defaultMessage: "Send all notifications to a single topic"})}
                            </label>
                        }
                    >
                        <label class="integration-url-label" for={ids.slack_topics}>
                            {$t({defaultMessage: "Topics to use"})}
                        </label>
                        <select
                            id={ids.slack_topics}
                            class="integration-url-input"
                            disabled={!to_channel()}
                            onChange={(event) => {
                                const value = event.currentTarget.value;
                                set_slack_topics(
                                    value === "map_topics_to_slack_channels" ||
                                        value === "send_all_to_a_topic"
                                        ? value
                                        : undefined,
                                );
                            }}
                        >
                            <option value="" selected={slack_topics() === undefined} disabled>
                                {$t({defaultMessage: "Select notification topics"})}
                            </option>
                            <option
                                value="map_topics_to_slack_channels"
                                selected={slack_topics() === "map_topics_to_slack_channels"}
                            >
                                {$t({defaultMessage: "Topics named after Slack channels"})}
                            </option>
                            <option
                                value="send_all_to_a_topic"
                                selected={slack_topics() === "send_all_to_a_topic"}
                            >
                                {$t({defaultMessage: "Send all notifications to a single topic"})}
                            </option>
                        </select>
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
                            class="integration-url-input"
                            maxlength={state.realm.max_topic_length}
                            placeholder={
                                empty_topic_allowed()
                                    ? state.realm.realm_empty_topic_display_name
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
                                <Show
                                    when={option.key === branches_option_key}
                                    fallback={
                                        <Show
                                            when={is_checkbox_option(option.input_type)}
                                            fallback={
                                                <Show when={option.input_type === "text"}>
                                                    <label class="integration-url-label">
                                                        {option.label}
                                                        <input
                                                            type="text"
                                                            class="integration-url-input"
                                                            value={String(
                                                                option_values()[option.key] ?? "",
                                                            )}
                                                            onInput={(event) => {
                                                                const value =
                                                                    event.currentTarget.value;
                                                                set_option_values((values) => ({
                                                                    ...values,
                                                                    [option.key]: value,
                                                                }));
                                                            }}
                                                        />
                                                    </label>
                                                </Show>
                                            }
                                        >
                                            <label class="integration-url-checkbox">
                                                <input
                                                    type="checkbox"
                                                    checked={option_values()[option.key] === true}
                                                    onChange={(event) => {
                                                        const checked = event.currentTarget.checked;
                                                        set_option_values((values) => ({
                                                            ...values,
                                                            [option.key]: checked,
                                                        }));
                                                    }}
                                                />
                                                {option.label}
                                            </label>
                                        </Show>
                                    }
                                >
                                    <label class="integration-url-checkbox">
                                        <input
                                            id={ids.all_branches}
                                            type="checkbox"
                                            checked={all_branches()}
                                            onChange={(event) => {
                                                const checked = event.currentTarget.checked;
                                                set_all_branches(checked);
                                                // As the web app, filtering
                                                // starts with "main".
                                                if (!checked && branches().length === 0) {
                                                    set_branches(["main"]);
                                                }
                                            }}
                                        />
                                        {$t({
                                            defaultMessage: "Send notifications for all branches",
                                        })}
                                    </label>
                                    <Show when={!all_branches()}>
                                        <label class="integration-url-label" for={ids.branches}>
                                            {$t({
                                                defaultMessage:
                                                    "Which branches should notifications be sent for?",
                                            })}
                                        </label>
                                        <BranchPills
                                            input_id={ids.branches}
                                            branches={branches()}
                                            on_change={set_branches}
                                        />
                                    </Show>
                                </Show>
                            </Show>
                        )}
                    </For>

                    <Show when={integration()?.all_event_types}>
                        {(events) => (
                            <>
                                <label class="integration-url-checkbox">
                                    <input
                                        id={ids.filter_events}
                                        type="checkbox"
                                        checked={filter_events()}
                                        onChange={(event) => {
                                            const checked = event.currentTarget.checked;
                                            set_filter_events(checked);
                                            if (checked) {
                                                set_selected_events([...events()]);
                                            }
                                        }}
                                    />
                                    {$t({
                                        defaultMessage:
                                            "Filter events that will trigger notifications?",
                                    })}
                                </label>
                                <Show when={filter_events()}>
                                    <fieldset class="integration-url-events">
                                        <legend class="integration-url-label">
                                            {$t({defaultMessage: "Events to include:"})}
                                        </legend>
                                        <div class="integration-url-event-buttons">
                                            <button
                                                type="button"
                                                class="integration-url-button integration-url-button-subtle"
                                                onClick={() => {
                                                    set_selected_events([...events()]);
                                                }}
                                            >
                                                {$t({defaultMessage: "Check all"})}
                                            </button>
                                            <button
                                                type="button"
                                                class="integration-url-button integration-url-button-subtle"
                                                onClick={() => {
                                                    set_selected_events([]);
                                                }}
                                            >
                                                {$t({defaultMessage: "Uncheck all"})}
                                            </button>
                                        </div>
                                        <For each={events().toSorted((a, b) => a.localeCompare(b))}>
                                            {(event_type) => (
                                                <label class="integration-url-checkbox integration-url-event">
                                                    <input
                                                        type="checkbox"
                                                        value={event_type}
                                                        checked={selected_events().includes(
                                                            event_type,
                                                        )}
                                                        onChange={(event) => {
                                                            const checked =
                                                                event.currentTarget.checked;
                                                            set_selected_events((selected) =>
                                                                checked
                                                                    ? [...selected, event_type]
                                                                    : selected.filter(
                                                                          (name) =>
                                                                              name !== event_type,
                                                                      ),
                                                            );
                                                        }}
                                                    />
                                                    {event_type}
                                                </label>
                                            )}
                                        </For>
                                    </fieldset>
                                </Show>
                            </>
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
                <div class="integration-url-footer">
                    <button
                        type="button"
                        class="integration-url-button integration-url-button-plain"
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        {$t({defaultMessage: "Close"})}
                    </button>
                    <button
                        type="submit"
                        class="integration-url-button integration-url-button-primary"
                        disabled={!can_copy()}
                    >
                        {copied()
                            ? $t({defaultMessage: "Copied!"})
                            : $t({defaultMessage: "Copy URL"})}
                    </button>
                </div>
            </form>
        </dialog>
    );
}
