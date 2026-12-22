// The banners above a message's edit form, as zulip/zulip's
// compose_validate.ts (Apache-2.0) adds them there: people and groups
// that the edit mentions who are not in the channel, links to a
// private channel, and a mention that notifies everyone in a large
// channel. What the message had before the edit is not warned about.

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, flush} from "solid-js";

import {ComposeBannerRow} from "../compose/compose_banner_row.tsx";
import type {WildcardBanner} from "../compose/compose_validate.ts";
import {validate_wildcard_mention} from "../compose/compose_validate.ts";
import {
    channels_needing_subscribers,
    compose_warnings,
    warning_key,
} from "../compose/compose_warnings.ts";
import type {MentionWarning} from "../compose/mention_warnings.tsx";
import {
    SubscribeThemButton,
    is_mention_warning,
    mention_warning_text,
    wildcard_text,
} from "../compose/mention_warnings.tsx";
import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

export type EditWarnings = {
    view: () => JSX.Element;
    // Whether the message may be saved. If not, a banner says why.
    may_save: () => boolean;
};

export function create_edit_warnings(options: {
    message: () => Message | undefined;
    content: () => string;
    // Undefined until it is loaded.
    original: () => string | undefined;
    get_textarea: () => HTMLTextAreaElement | undefined;
    // Saves the message, as the user confirmed a wildcard mention.
    save: () => void;
}): EditWarnings {
    const {state, actions} = use_app();
    const [dismissed, set_dismissed] = createSignal<ReadonlySet<string>>(new Set());
    const [wildcard, set_wildcard] = createSignal<WildcardBanner | undefined>(undefined);
    let wildcard_acknowledged = false;

    const recipient = (): {kind: "channel"; channel_id: number; topic: string} | undefined => {
        const message = options.message();
        return message?.type === "stream"
            ? {kind: "channel", channel_id: message.stream_id, topic: message.topic}
            : undefined;
    };

    function warnings_of(content: string): MentionWarning[] {
        const to = recipient();
        return to === undefined
            ? []
            : compose_warnings(to, content, state).filter((warning) => is_mention_warning(warning));
    }

    const is_changed = (): boolean =>
        options.original() !== undefined && options.content() !== options.original();

    const warning_by_key = createMemo(() => {
        const shown = new Map<string, MentionWarning>();
        if (!is_changed()) {
            return shown;
        }
        const known = new Set(
            warnings_of(options.original() ?? "").map((warning) => warning_key(warning)),
        );
        for (const warning of warnings_of(options.content())) {
            const key = warning_key(warning);
            if (!known.has(key) && !dismissed().has(key)) {
                shown.set(key, warning);
            }
        }
        return shown;
    });
    const warning_keys = createMemo(() => warning_by_key().keys().toArray(), {
        equals: (a, b) => a.length === b.length && a.every((key, index) => key === b[index]),
    });

    // Fetches the subscribers that the warnings need.
    createEffect(
        () => {
            const to = recipient();
            return to === undefined || !is_changed()
                ? []
                : channels_needing_subscribers(to, options.content(), state);
        },
        (channel_ids) => {
            for (const channel_id of channel_ids) {
                void (async () => {
                    try {
                        await actions.load_channel_subscribers(channel_id);
                    } catch {
                        // The warnings then assume the worst.
                    }
                })();
            }
        },
    );

    function channel_name(channel_id: number): string {
        return (
            (state.channels[channel_id] ?? state.unsubscribed_channels[channel_id])?.name ??
            String(channel_id)
        );
    }

    function warning_actions(warning: MentionWarning): JSX.Element {
        return warning.kind === "recipient_not_subscribed" ? (
            <SubscribeThemButton warning={warning} />
        ) : undefined;
    }

    return {
        may_save() {
            const message = options.message();
            // Those who were notified already are not notified again.
            const banner =
                message?.type === "stream" && !message.is_stream_wildcard_mentioned
                    ? validate_wildcard_mention(
                          options.content(),
                          message.stream_id,
                          state,
                          wildcard_acknowledged,
                      )?.banner
                    : undefined;
            set_wildcard(banner);
            return banner === undefined;
        },
        view: () => (
            <Show when={wildcard() !== undefined || warning_keys().length > 0}>
                <div class="compose-banners">
                    <Show when={wildcard()}>
                        {(banner) => (
                            <ComposeBannerRow
                                type={banner().kind === "wildcard_warning" ? "warning" : "error"}
                                kind={banner().kind.replaceAll("_", "-")}
                                closable={banner().kind !== "wildcard_warning"}
                                on_close={() => {
                                    set_wildcard(undefined);
                                    options.get_textarea()?.focus();
                                }}
                                text={wildcard_text(banner(), channel_name)}
                                actions={
                                    <Show when={banner().kind === "wildcard_warning"}>
                                        <Button
                                            variant="primary"
                                            size="small"
                                            onClick={() => {
                                                wildcard_acknowledged = true;
                                                set_wildcard(undefined);
                                                flush();
                                                options.save();
                                            }}
                                        >
                                            {$t({defaultMessage: "Yes, save"})}
                                        </Button>
                                    </Show>
                                }
                            />
                        )}
                    </Show>
                    <For each={warning_keys()}>
                        {(key) => (
                            <Show when={warning_by_key().get(key)}>
                                {(warning) => (
                                    <ComposeBannerRow
                                        type="warning"
                                        kind={warning().kind.replaceAll("_", "-")}
                                        closable
                                        on_close={() => {
                                            set_dismissed((keys) => new Set([...keys, key]));
                                            options.get_textarea()?.focus();
                                        }}
                                        text={mention_warning_text(state, warning(), channel_name)}
                                        actions={warning_actions(warning())}
                                    />
                                )}
                            </Show>
                        )}
                    </For>
                </div>
            </Show>
        ),
    };
}
