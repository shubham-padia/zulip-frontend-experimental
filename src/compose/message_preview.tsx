// The preview of a message being written, in the compose box and in
// the message edit form, as zulip/zulip's
// compose_ui.render_and_show_preview (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createSignal, flush} from "solid-js";

import {get_loaded_server_emoji_data} from "../emoji/use_emoji_data.ts";
import {$t} from "../i18n.ts";
import {render_local_echo} from "../markdown/local_echo.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";

import {should_enter_send} from "./enter_sends.ts";

// The message's HTML, once it is rendered.
type Preview = {
    content: string;
    rendered: string | undefined;
    // Whether the server's rendering has yet to arrive.
    pending: boolean;
    failed: boolean;
};

export type MessagePreview = {
    // Whether the preview is in place of the text. Reactive.
    is_shown: () => boolean;
    hide: () => void;
    // Shows or hides it, and moves the focus to the button or the text.
    toggle: () => void;
    // Where the text shows otherwise.
    view: () => JSX.Element;
};

export function create_message_preview(options: {
    content: () => string;
    // The channel the message goes to, if any.
    channel_id: () => number | undefined;
    get_textarea: () => HTMLTextAreaElement | undefined;
    // The button that toggles it.
    get_button: () => HTMLButtonElement | undefined;
    // Sends or saves the message, for the key that would do so in the
    // text.
    submit: () => void;
    class?: string;
}): MessagePreview {
    const {state, actions} = use_app();
    const [preview, set_preview] = createSignal<Preview | undefined>(undefined);
    // Counts renders, so that a late response to an earlier one does
    // not apply.
    let render_count = 0;

    async function show(): Promise<void> {
        render_count += 1;
        const count = render_count;
        const content = options.content();
        // As Zulip, a message that this client can render shows its
        // local rendering at once, until the server's arrives.
        const local_rendering =
            content === ""
                ? undefined
                : render_local_echo(
                      content,
                      state,
                      get_loaded_server_emoji_data(state.realm.server_emoji_data_url),
                  )?.content;
        set_preview({
            content,
            rendered: local_rendering,
            pending: content !== "",
            failed: false,
        });
        if (content === "") {
            return;
        }
        let result: Preview;
        try {
            const rendered = await actions.render_message(content, {
                channel_id: options.channel_id(),
            });
            result = {content, rendered, pending: false, failed: false};
        } catch {
            result = {content, rendered: undefined, pending: false, failed: true};
        }
        if (count === render_count) {
            set_preview(result);
        }
    }

    function hide(): void {
        render_count += 1;
        set_preview(undefined);
    }

    function toggle(): void {
        if (preview() === undefined) {
            void show();
            flush();
            options.get_button()?.focus();
        } else {
            hide();
            flush();
            options.get_textarea()?.focus();
        }
    }

    return {
        is_shown: () => preview() !== undefined,
        hide,
        toggle,
        view: () => (
            <Show when={preview()}>
                {(current) => (
                    <div
                        class={["compose-preview", options.class]}
                        tabindex={0}
                        role="region"
                        aria-label={$t({defaultMessage: "Message preview"})}
                        aria-busy={current().pending ? "true" : undefined}
                        onKeyDown={(event) => {
                            // As Zulip's
                            // handle_enter_key_with_preview_open.
                            if (event.key !== "Enter") {
                                return;
                            }
                            event.preventDefault();
                            if (should_enter_send(event, state.user_settings.enter_sends)) {
                                options.submit();
                            } else {
                                toggle();
                            }
                        }}
                    >
                        <Switch>
                            <Match when={current().content === ""}>
                                <p class="compose-preview-message">
                                    {$t({defaultMessage: "Nothing to preview"})}
                                </p>
                            </Match>
                            <Match when={current().failed}>
                                <p class="compose-preview-message">
                                    {$t({defaultMessage: "Failed to generate preview"})}
                                </p>
                            </Match>
                            <Match when={current().rendered === undefined}>
                                <p class="compose-preview-message compose-preview-loading">
                                    {$t({defaultMessage: "Loading…"})}
                                </p>
                            </Match>
                            <Match when={current().rendered}>
                                {(rendered) => (
                                    <RenderedContent
                                        message={{
                                            content: rendered(),
                                            is_stream_wildcard_mentioned: false,
                                            is_topic_wildcard_mentioned: false,
                                        }}
                                    />
                                )}
                            </Match>
                        </Switch>
                    </div>
                )}
            </Show>
        ),
    };
}
