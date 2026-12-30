// The preview of a message being written, in the compose box and in
// the message edit form, as zulip/zulip's
// compose_ui.render_and_show_preview (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createEffect, createMemo, createSignal, flush} from "solid-js";

import {get_loaded_server_emoji_data} from "../emoji/use_emoji_data.ts";
import {$t} from "../i18n.ts";
import {render_local_echo} from "../markdown/local_echo.ts";
import {is_status_message} from "../markdown/markdown.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import type {UrlEmbedPreview} from "../state/types.ts";
import {escape_html} from "../util.ts";

import {should_enter_send} from "./enter_sends.ts";
import {loading_thumbnail_paths, wait_for_thumbnail} from "./thumbnail_polling.ts";

// The message's HTML, once it is rendered.
type Preview = {
    content: string;
    rendered: string | undefined;
    // Whether the server's rendering has yet to arrive.
    pending: boolean;
    failed: boolean;
    // The website previews that had arrived when the message was sent
    // to be rendered. Only later ones are newer than the rendering.
    earlier_embeds: UrlEmbedPreview | undefined;
};

export type MessagePreview = {
    // Whether the preview is in place of the text. Reactive.
    is_shown: () => boolean;
    hide: () => void;
    // Shows or hides it, and moves the focus to the button or the text.
    toggle: () => void;
    // Sends or saves the message, or goes back to the text, for an
    // Enter key press.
    handle_enter: (event: KeyboardEvent) => void;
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
    const [text_height, set_text_height] = createSignal<number | undefined>(undefined);
    // Counts renders, so that a late response to an earlier one does
    // not apply.
    let render_count = 0;
    // As Zulip's apply_preview_embeds: the server renders the message
    // again when it fetched the websites that it links to.
    const rendered = createMemo(() => {
        const current = preview();
        const embeds = state.url_embed_preview;
        return current?.pending === false &&
            embeds !== undefined &&
            embeds !== current.earlier_embeds &&
            embeds.content === current.content
            ? embeds.rendered_content
            : current?.rendered;
    });
    // As Zulip's apply_server_preview_render, a /me message starts
    // with the user's name.
    function with_sender(html: string): string {
        const prefix = "<p>/me";
        const user = state.users[state.current_user_id];
        return is_status_message(preview()?.content ?? "") &&
            html.startsWith(prefix) &&
            user !== undefined
            ? `<p><strong>${escape_html(user.full_name)}</strong>${html.slice(prefix.length)}`
            : html;
    }
    createEffect(
        () => {
            const current = preview();
            return current?.pending === false
                ? {content: current.content, html: rendered()}
                : undefined;
        },
        (current) => {
            const paths = loading_thumbnail_paths(current?.html ?? "");
            if (current === undefined || paths.length === 0) {
                return undefined;
            }
            const controller = new AbortController();
            void (async () => {
                if (await wait_for_thumbnail(paths, actions.has_thumbnail, controller.signal)) {
                    await render(current.content);
                }
            })();
            return () => {
                controller.abort();
            };
        },
    );

    // Replaces the preview with the server's rendering of its message.
    async function render(content: string): Promise<void> {
        render_count += 1;
        const count = render_count;
        const earlier_embeds = state.url_embed_preview;
        let html: string | undefined;
        try {
            html = await actions.render_message(content, {
                channel_id: options.channel_id(),
                populate_url_embed_data: true,
            });
        } catch {
            // The preview says so.
        }
        if (count === render_count) {
            set_preview({
                content,
                rendered: html,
                pending: false,
                failed: html === undefined,
                earlier_embeds,
            });
        }
    }

    function show(): void {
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
        // As in Zulip, the preview is at least as tall as the text,
        // so that the box does not jump.
        set_text_height(options.get_textarea()?.offsetHeight);
        set_preview({
            content,
            rendered: local_rendering,
            pending: content !== "",
            failed: false,
            earlier_embeds: undefined,
        });
        if (content !== "") {
            void render(content);
        }
    }

    function hide(): void {
        render_count += 1;
        set_preview(undefined);
    }

    function toggle(): void {
        if (preview() === undefined) {
            show();
            flush();
            options.get_button()?.focus();
        } else {
            hide();
            flush();
            options.get_textarea()?.focus();
        }
    }

    // As Zulip's handle_enter_key_with_preview_open.
    function handle_enter(event: KeyboardEvent): void {
        if (should_enter_send(event, state.user_settings.enter_sends)) {
            options.submit();
        } else {
            toggle();
        }
    }

    return {
        is_shown: () => preview() !== undefined,
        hide,
        toggle,
        handle_enter,
        view: () => (
            <Show when={preview()}>
                {(current) => (
                    <div
                        class={["compose-preview", options.class]}
                        style={{"--message-text-height": `${text_height() ?? 0}px`}}
                        tabindex={0}
                        role="region"
                        aria-label={$t({defaultMessage: "Message preview"})}
                        aria-busy={current().pending ? "true" : undefined}
                        onKeyDown={(event) => {
                            // What is in the message has its own use for it.
                            const in_control =
                                event.target instanceof Element &&
                                event.target.closest("a, button, [role=button]") !== null;
                            if (event.key === "Enter" && !in_control) {
                                event.preventDefault();
                                handle_enter(event);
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
                            <Match when={rendered() === undefined}>
                                <p class="compose-preview-message compose-preview-loading">
                                    {$t({defaultMessage: "Loading…"})}
                                </p>
                            </Match>
                            <Match when={rendered()}>
                                {(html) => (
                                    <RenderedContent
                                        message={{
                                            content: with_sender(html()),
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
