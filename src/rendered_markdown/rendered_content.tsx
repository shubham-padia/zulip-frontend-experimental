import type {JSX} from "@solidjs/web";
import "katex/dist/katex.css";
import {createEffect, createMemo, untrack} from "solid-js";
import * as z from "zod/mini";

import {vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {open_lightbox} from "../lightbox/lightbox.tsx";
import {clicked_lightbox_media, collect_lightbox_media} from "../lightbox/lightbox_media.ts";
import {read_playgrounds} from "../settings/api/playgrounds.ts";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import type {AppState, Message} from "../state/types.ts";
import {is_user_in_group} from "../state/user_groups.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";

import {alert_words_to_highlight} from "./alert_words.ts";
import {
    copy_code_on_click,
    group_playgrounds_by_language,
    open_playground_on_click,
    update_playground_buttons,
} from "./code_blocks.ts";
import {log_in_icon} from "./dom_icons.ts";
import {move_mention_popover, open_mention_popover} from "./mention_popovers.ts";
import {
    IMAGE_WRAPPER_SELECTOR,
    postprocess_content,
    toggle_spoiler,
    upload_path,
} from "./postprocess_content.ts";
import type {UploadMedia} from "./postprocess_content.ts";
import {image_preview_settings} from "./thumbnail.ts";
import "./code_blocks.css";
import "./code_highlight.css";
import "./embeds.css";
import "./rendered_markdown.css";

// A user group, as a mention of it in content shows it.
export function content_user_group(
    group_id: number,
    state: AppState,
): {name: string; has_current_user: boolean} | undefined {
    const group = state.user_groups[group_id];
    return (
        group && {
            name: get_display_group_name(group.name),
            has_current_user: is_user_in_group(group_id, state.current_user_id, state),
        }
    );
}

// Whether a mention of the user in content says "(guest)".
export function content_show_guest_indicator(
    user_id: number,
    state: Pick<AppState, "users" | "realm">,
): boolean {
    return state.realm.realm_enable_guest_user_indicator && state.users[user_id]?.is_guest === true;
}

// As login_to_view_image_button.hbs.
function login_to_view_image_button(log_in: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action-button action-button-secondary login-to-view-image";
    button.append(log_in_icon(), $t({defaultMessage: "Log in to view image"}));
    button.addEventListener("click", log_in);
    return button;
}

// A message's server-rendered content. This is the one place the
// client inserts HTML it did not build itself. `content` replaces the
// message's own HTML, such as the status of a /me message.
export function RenderedContent(props: {
    // The message, or a preview's stand-in for one.
    message: Pick<
        Message,
        "content" | "is_stream_wildcard_mentioned" | "is_topic_wildcard_mentioned"
    > &
        Partial<Pick<Message, "has_alert_word">>;
    content?: string;
    class?: string;
}): JSX.Element {
    const {state, actions} = use_app();
    const playgrounds = createMemo(() =>
        group_playgrounds_by_language(read_playgrounds(state.settings_data)),
    );

    async function load_media(
        {element, attribute, path}: UploadMedia,
        is_current: () => boolean,
    ): Promise<void> {
        // Only the latest request for an element's attribute applies,
        // as hovering switches an animated image back and forth.
        const key = `upload_${attribute}`;
        element.dataset[key] = path;
        try {
            const url = await actions.get_upload_url(path);
            if (is_current() && element.dataset[key] === path) {
                element.setAttribute(attribute, url);
                element.classList.remove("upload-media-loading");
            }
        } catch {
            element.classList.replace("upload-media-loading", "upload-media-failed");
            offer_login_for_image(element);
        }
    }

    // As message_list_view.ts: the server may refuse an image to
    // someone who is not logged in, such as when too many are viewed.
    function offer_login_for_image(element: Element): void {
        if (state.is_spectator && element instanceof HTMLImageElement) {
            element
                .closest(IMAGE_WRAPPER_SELECTOR)
                ?.replaceWith(login_to_view_image_button(actions.log_in));
        }
    }

    // As Zulip's message_list_hover.ts: an animated image plays
    // while hovered.
    function watch_animated_image(media: UploadMedia, is_current: () => boolean): void {
        const {element, animated_path} = media;
        if (animated_path === undefined) {
            return;
        }
        const preview = element.closest(IMAGE_WRAPPER_SELECTOR);
        element.addEventListener("mouseenter", () => {
            preview?.classList.add("animated-preview-hover");
            void load_media({...media, path: animated_path}, is_current);
        });
        element.addEventListener("mouseleave", () => {
            preview?.classList.remove("animated-preview-hover");
            void load_media(media, is_current);
        });
    }

    async function open_upload(path: string): Promise<void> {
        const url = await actions.get_upload_url(path);
        window.open(url, "_blank", "noopener,noreferrer");
    }

    // The sender of the message a preview is in, by their current
    // name.
    function sender_full_name(element: Element): string | undefined {
        const message_id = element.closest<HTMLElement>("[data-message-id]")?.dataset["messageId"];
        const message = message_id === undefined ? undefined : state.messages[Number(message_id)];
        if (message === undefined) {
            return undefined;
        }
        return state.users[message.sender_id]?.full_name ?? message.sender_full_name;
    }

    function on_click(event: MouseEvent): void {
        if (!(event.target instanceof Element)) {
            return;
        }
        if (
            copy_code_on_click(event.target) ||
            open_playground_on_click(event.target, playgrounds())
        ) {
            return;
        }
        // A click that ends a selection of the header's text selects it.
        const is_selecting = document.getSelection()?.type === "Range";
        if (!is_selecting && toggle_spoiler(event.target)) {
            event.preventDefault();
            return;
        }
        if (open_mention_popover(event.target, state)) {
            event.preventDefault();
            return;
        }
        const media = clicked_lightbox_media(event.target);
        if (media !== undefined) {
            event.preventDefault();
            open_lightbox({
                ...collect_lightbox_media(media),
                get_upload_url: actions.get_upload_url,
                sender_full_name,
            });
            return;
        }
        // Uploads open through a blob URL, since a plain link carries
        // no credentials.
        const href = event.target.closest("a")?.getAttribute("href");
        const path = href === null || href === undefined ? undefined : upload_path(href);
        if (path !== undefined) {
            event.preventDefault();
            void open_upload(path);
        }
    }

    function on_keydown(event: KeyboardEvent): void {
        // Spoiler headers are buttons, so Enter and Space toggle them.
        if (
            (event.key === "Enter" || event.key === " ") &&
            event.target instanceof Element &&
            event.target.classList.contains("spoiler-header") &&
            toggle_spoiler(event.target)
        ) {
            event.preventDefault();
        }
    }

    // As Zulip's alert_words.process_message, only a message the
    // server flags has alert words to look for.
    const alert_words = createMemo(() =>
        props.message.has_alert_word === true
            ? alert_words_to_highlight(
                  read_setting(state.settings_data, "alert_words", z.array(z.string())) ?? [],
              )
            : [],
    );

    const processed = createMemo(() =>
        postprocess_content(props.content ?? props.message.content, {
            current_user_id: state.current_user_id,
            is_stream_wildcard_mentioned: props.message.is_stream_wildcard_mentioned,
            is_topic_wildcard_mentioned: props.message.is_topic_wildcard_mentioned,
            user_full_name: (user_id) => state.users[user_id]?.full_name,
            user_id_of_email: (email) =>
                Object.values(state.users).find((user) => user.email === email)?.user_id,
            show_guest_indicator: (user_id) => content_show_guest_indicator(user_id, state),
            is_bot: (user_id) => state.users[user_id]?.is_bot === true,
            user_group: (group_id) => content_user_group(group_id, state),
            channel_name: (channel_id) => find_channel(state, channel_id)?.name,
            channel_color: (channel_id) =>
                vivid_channel_color(subscription_color(state, channel_id)),
            empty_topic_display_name: state.realm.realm_empty_topic_display_name,
            twenty_four_hour_time: state.user_settings.twenty_four_hour_time,
            image_previews: image_preview_settings(state.settings_data),
            emojiset: state.user_settings.emojiset,
            alert_words: alert_words(),
        }),
    );

    const element = createMemo(() => {
        const div = document.createElement("div");
        div.className = ["rendered-markdown", props.class ?? "message-content"].join(" ");
        // As Zulip's rtl.ts: the content reads in the direction of
        // its own first letters, whatever the UI's language.
        div.dir = "auto";
        div.addEventListener("click", on_click);
        div.addEventListener("keydown", on_keydown);
        div.append(processed().fragment);
        // As Zulip's rendered_markdown.ts: a video the browser cannot
        // play is hidden, and its link remains.
        for (const video of div.querySelectorAll("video")) {
            video.addEventListener("error", () => {
                video
                    .closest(".message-media-preview-video")
                    ?.classList.add("video-format-unsupported");
            });
            // Safari, the only browser with gesture events, shows no
            // first frame otherwise.
            if ("GestureEvent" in window) {
                video.load();
            }
        }
        for (const img of div.querySelectorAll("img")) {
            img.addEventListener("error", () => {
                offer_login_for_image(img);
            });
        }
        return div;
    });

    createEffect(element, (content, previous) => {
        if (previous !== undefined) {
            // Untracked: only new content moves the popover.
            untrack(() => {
                move_mention_popover(previous, content);
            });
        }
    });

    createEffect(
        () => ({div: element(), by_language: playgrounds()}),
        ({div, by_language}) => {
            update_playground_buttons(div, by_language);
        },
    );

    createEffect(
        () => processed().upload_media,
        (upload_media) => {
            const status = {current: true};
            const is_current = (): boolean => status.current;
            for (const media of upload_media) {
                void load_media(media, is_current);
                watch_animated_image(media, is_current);
            }
            return () => {
                status.current = false;
            };
        },
    );

    return <>{element()}</>;
}
