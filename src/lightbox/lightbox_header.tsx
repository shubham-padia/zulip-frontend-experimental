// The lightbox's header: what is shown, who sent it, and what to do
// with it.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {download_file} from "../links.ts";
import {
    close_icon,
    download_icon,
    external_link_icon,
    zoom_in_icon,
    zoom_out_icon,
    zoom_reset_icon,
} from "../rendered_markdown/dom_icons.ts";

import {LightboxButton} from "./lightbox_button.tsx";
import type {LightboxMedia} from "./lightbox_media.ts";
import {file_name} from "./lightbox_media.ts";
import type {PanZoom} from "./pan_zoom.ts";
import {MAX_ZOOM, MIN_ZOOM, ZOOM_STEP} from "./pan_zoom.ts";

export function LightboxHeader(props: {
    media: LightboxMedia;
    // Who sent the message that the media is in.
    sender: string | undefined;
    pan_zoom: PanZoom;
    on_open: () => void;
    on_close: () => void;
}): JSX.Element {
    return (
        <header class="lightbox-header">
            <div class="lightbox-description">
                <span
                    dir="auto"
                    class="lightbox-title"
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
                <Show when={props.sender}>
                    {(name) => (
                        <span class="lightbox-sender">
                            {$t({defaultMessage: "Shared by {name}"}, {name: name()})}
                        </span>
                    )}
                </Show>
            </div>
            <div class="lightbox-actions">
                <Show when={props.media.kind === "image"}>
                    <LightboxButton
                        class="lightbox-button lightbox-zoom-out"
                        label={$t({defaultMessage: "Zoom out"})}
                        icon={zoom_out_icon}
                        disabled={props.pan_zoom.zoom() === MIN_ZOOM}
                        on_click={() => {
                            props.pan_zoom.zoom_by(1 / ZOOM_STEP);
                        }}
                    />
                    <LightboxButton
                        class="lightbox-button lightbox-zoom-in"
                        label={$t({defaultMessage: "Zoom in"})}
                        icon={zoom_in_icon}
                        disabled={props.pan_zoom.zoom() === MAX_ZOOM}
                        on_click={() => {
                            props.pan_zoom.zoom_by(ZOOM_STEP);
                        }}
                    />
                    <LightboxButton
                        class="lightbox-button lightbox-zoom-reset"
                        label={$t({defaultMessage: "Reset zoom"})}
                        icon={zoom_reset_icon}
                        disabled={props.pan_zoom.is_reset()}
                        on_click={props.pan_zoom.reset}
                    />
                    <span class="lightbox-separator" aria-hidden="true" />
                </Show>
                <LightboxButton
                    class="lightbox-button lightbox-open"
                    label={$t({defaultMessage: "Open"})}
                    icon={external_link_icon}
                    on_click={props.on_open}
                />
                <Show when={props.media.download_url}>
                    {(url) => (
                        <LightboxButton
                            class="lightbox-button lightbox-download"
                            label={$t({defaultMessage: "Download"})}
                            icon={download_icon}
                            on_click={() => {
                                download_file(url(), file_name(props.media.url));
                            }}
                        />
                    )}
                </Show>
                <LightboxButton
                    class="lightbox-button lightbox-close"
                    label={$t({defaultMessage: "Close"})}
                    hotkey="Esc"
                    icon={close_icon}
                    autofocus
                    on_click={props.on_close}
                />
            </div>
        </header>
    );
}
