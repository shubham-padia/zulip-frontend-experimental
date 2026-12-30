// The line at the foot of the lightbox: who sent the image or video,
// what they wrote with it, and what to do with it.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";

import {$t} from "../i18n.ts";
import {
    CloseIcon,
    DownloadIcon,
    MoreVerticalIcon,
    ReplyIcon,
    ZoomInIcon,
    ZoomOutIcon,
} from "../icons.tsx";
import {download_file} from "../links.ts";
import {format_full_time} from "../message_feed/time_format.ts";
import {ignore_rest_of_tap} from "../popovers/popover_sheet.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

import {LightboxButton} from "./lightbox_button.tsx";
import type {LightboxMedia} from "./lightbox_media.ts";
import {file_name} from "./lightbox_media.ts";
import {
    offers_reply,
    reply_to_message_blocked_reason,
    sent_time,
    words_beside_media,
} from "./lightbox_message.ts";
import {LightboxMoreMenu} from "./lightbox_more_menu.tsx";
import {lightbox_position} from "./lightbox_pager.tsx";
import type {PanZoom} from "./pan_zoom.ts";
import {MAX_ZOOM, MIN_ZOOM, ZOOM_STEP} from "./pan_zoom.ts";

function MediaTitle(props: {class: string; media: LightboxMedia}): JSX.Element {
    return (
        <span
            dir="auto"
            class={props.class}
            data-tooltip={props.media.title}
            data-tooltip-note={
                file_name(props.media.url) === props.media.title
                    ? undefined
                    : $t(
                          {defaultMessage: "File name: {filename}"},
                          {filename: file_name(props.media.url)},
                      )
            }
        >
            {props.media.title}
        </span>
    );
}

function SenderLines(props: {media: LightboxMedia; message: Message}): JSX.Element {
    const {state} = use_app();
    const twenty_four_hour_time = (): boolean => state.user_settings.twenty_four_hour_time;
    return (
        <>
            <UserPicture
                class="lightbox-sender-picture"
                user_id={props.message.sender_id}
                width="30"
                height="30"
            />
            <div class="lightbox-sender-lines">
                <span dir="auto" class="lightbox-name">
                    {state.users[props.message.sender_id]?.full_name ??
                        props.message.sender_full_name}
                </span>
                <span class="lightbox-origin">
                    <span
                        class="lightbox-time"
                        data-tooltip={format_full_time(
                            props.message.timestamp,
                            twenty_four_hour_time(),
                        )}
                    >
                        {sent_time(props.message, new Date(), twenty_four_hour_time())}
                    </span>
                    <MediaTitle class="lightbox-file" media={props.media} />
                </span>
            </div>
        </>
    );
}

export function LightboxFoot(props: {
    media: LightboxMedia;
    // Undefined for media outside a message.
    message: Message | undefined;
    index: number;
    count: number;
    // Whether the media could not be loaded.
    failed: boolean;
    pan_zoom: PanZoom;
    menu_open: boolean;
    on_menu_toggle: (open: boolean) => void;
    on_open: () => void;
    on_reply: () => void;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    const [more_button, set_more_button] = createSignal<HTMLButtonElement>();
    const words = createMemo(() =>
        props.message === undefined ? "" : words_beside_media(props.message),
    );
    const can_zoom = (): boolean => props.media.kind === "image" && !props.failed;
    const reply_to = (): Message | undefined =>
        props.message !== undefined && offers_reply(props.media, props.message, state)
            ? props.message
            : undefined;

    return (
        <footer class="lightbox-foot">
            <div class="lightbox-sender">
                <Show
                    when={props.message}
                    fallback={<MediaTitle class="lightbox-name" media={props.media} />}
                >
                    {(message) => <SenderLines media={props.media} message={message()} />}
                </Show>
            </div>
            <Show when={words()}>
                {(text) => (
                    <div class="lightbox-words">
                        <p
                            dir="auto"
                            class="lightbox-words-text"
                            data-tooltip={text()}
                            data-tooltip-truncated=""
                        >
                            {text()}
                        </p>
                    </div>
                )}
            </Show>
            <div class="lightbox-actions">
                <Show when={props.count > 1}>
                    <span class="lightbox-position" aria-live="polite">
                        {lightbox_position(props.index, props.count)}
                    </span>
                </Show>
                <Show when={can_zoom()}>
                    <Show when={!props.pan_zoom.is_reset()}>
                        <LightboxButton
                            class="lightbox-button lightbox-zoom lightbox-zoom-out"
                            label={$t({defaultMessage: "Zoom out"})}
                            icon={ZoomOutIcon}
                            disabled={props.pan_zoom.zoom() === MIN_ZOOM}
                            on_click={() => {
                                props.pan_zoom.zoom_by(1 / ZOOM_STEP);
                            }}
                        />
                    </Show>
                    <LightboxButton
                        class="lightbox-button lightbox-zoom lightbox-zoom-in"
                        label={$t({defaultMessage: "Zoom in"})}
                        icon={ZoomInIcon}
                        disabled={props.pan_zoom.zoom() === MAX_ZOOM}
                        on_click={() => {
                            props.pan_zoom.zoom_by(ZOOM_STEP);
                        }}
                    />
                </Show>
                <Show when={reply_to()}>
                    {(message) => (
                        <LightboxButton
                            class="lightbox-button lightbox-reply"
                            label={$t({defaultMessage: "Reply"})}
                            icon={ReplyIcon}
                            disabled_reason={reply_to_message_blocked_reason(message(), state)}
                            on_click={() => {
                                props.on_reply();
                            }}
                        />
                    )}
                </Show>
                <Show when={props.media.download_url}>
                    {(url) => (
                        <LightboxButton
                            class="lightbox-button lightbox-download"
                            label={$t({defaultMessage: "Download"})}
                            icon={DownloadIcon}
                            on_click={() => {
                                download_file(url(), file_name(props.media.url));
                            }}
                        />
                    )}
                </Show>
                <LightboxButton
                    ref={set_more_button}
                    class="lightbox-button lightbox-more"
                    label={$t({defaultMessage: "More"})}
                    icon={MoreVerticalIcon}
                    menu_open={props.menu_open}
                    on_click={() => {
                        props.on_menu_toggle(!props.menu_open);
                    }}
                />
                <LightboxButton
                    class="lightbox-button lightbox-close"
                    label={$t({defaultMessage: "Close"})}
                    hotkey="Esc"
                    icon={CloseIcon}
                    autofocus
                    on_click={() => {
                        props.on_close();
                    }}
                />
            </div>
            <Show when={props.menu_open ? more_button() : undefined}>
                {(anchor) => (
                    <LightboxMoreMenu
                        anchor={anchor()}
                        can_zoom={can_zoom()}
                        pan_zoom={props.pan_zoom}
                        on_open={() => {
                            props.on_open();
                        }}
                        on_close={(reason) => {
                            if (reason === "outside") {
                                // The press that closes the menu does not
                                // close the lightbox too.
                                ignore_rest_of_tap();
                            }
                            props.on_menu_toggle(false);
                        }}
                    />
                )}
            </Show>
        </footer>
    );
}
