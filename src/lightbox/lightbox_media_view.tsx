// The image, video or embedded player that the lightbox shows.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {Button} from "../controls/button.tsx";
import {Spinner} from "../controls/spinner.tsx";
import {$t} from "../i18n.ts";
import {ImageOffIcon, RetryIcon} from "../icons.tsx";

import type {LightboxMedia} from "./lightbox_media.ts";
import {full_image_size} from "./lightbox_media.ts";
import type {PanZoom} from "./pan_zoom.ts";

// The sandbox of embedded video players, as in Zulip.
const EMBED_SANDBOX =
    "allow-forms allow-modals allow-orientation-lock allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation allow-same-origin allow-scripts";

// The image as large as it is, or as fits in the frame.
function image_width(media: LightboxMedia): string | undefined {
    const size = full_image_size(media);
    return size === undefined
        ? undefined
        : `min(${size.width}px, 100cqw, ${(100 * size.width) / size.height}cqh)`;
}

function LoadingMedia(): JSX.Element {
    return (
        <span
            role="status"
            aria-label={$t({
                defaultMessage: "Loading…",
            })}
        >
            <Spinner class="lightbox-spinner" />
        </span>
    );
}

function MediaFailure(props: {media: LightboxMedia; on_retry: () => void}): JSX.Element {
    return (
        <div class="lightbox-failure" role="alert">
            <ImageOffIcon class="lightbox-failure-icon" />
            <strong class="lightbox-failure-title">
                {props.media.kind === "video"
                    ? $t({defaultMessage: "This video didn't load"})
                    : $t({defaultMessage: "This image didn't load"})}
            </strong>
            <span>
                {props.media.download_url === undefined
                    ? $t({defaultMessage: "Check your connection and try again."})
                    : $t({
                          defaultMessage:
                              "Check your connection and try again, or download the file.",
                      })}
            </span>
            <Button
                variant="secondary"
                class="lightbox-retry"
                onClick={() => {
                    props.on_retry();
                }}
            >
                <RetryIcon class="lightbox-retry-icon" />
                {$t({defaultMessage: "Retry"})}
            </Button>
        </div>
    );
}

export function LightboxMediaView(props: {
    media: LightboxMedia;
    // The full-size image, once it has loaded.
    loaded_src: string | undefined;
    // Whether it could not be loaded, with no preview to show instead.
    failed: boolean;
    on_video_error: () => void;
    on_retry: () => void;
    pan_zoom: PanZoom;
}): JSX.Element {
    return (
        <Switch>
            <Match when={props.failed}>
                <MediaFailure
                    media={props.media}
                    on_retry={() => {
                        props.on_retry();
                    }}
                />
            </Match>
            <Match when={props.media.kind === "image"}>
                <div
                    class={["lightbox-image-frame", {"lightbox-moving": props.pan_zoom.moving()}]}
                    onWheel={props.pan_zoom.on_wheel}
                    onPointerDown={props.pan_zoom.on_pointer_down}
                    onPointerMove={props.pan_zoom.on_pointer_move}
                    onPointerUp={props.pan_zoom.on_pointer_end}
                    onPointerCancel={props.pan_zoom.on_pointer_end}
                    onDblClick={() => {
                        if (props.pan_zoom.is_reset()) {
                            props.pan_zoom.zoom_by(2);
                        } else {
                            props.pan_zoom.reset();
                        }
                    }}
                >
                    <Show
                        when={props.loaded_src ?? props.media.preview_src}
                        fallback={<LoadingMedia />}
                    >
                        {(src) => (
                            <img
                                class="lightbox-image"
                                src={src()}
                                alt={props.media.title}
                                draggable="false"
                                style={{
                                    transform: props.pan_zoom.transform(),
                                    width: image_width(props.media),
                                }}
                            />
                        )}
                    </Show>
                </div>
            </Match>
            <Match when={props.media.kind === "video"}>
                <video
                    class="lightbox-video"
                    src={props.media.full_src}
                    controls
                    autoplay
                    onError={() => {
                        props.on_video_error();
                    }}
                />
            </Match>
            <Match when={props.media.embed_url}>
                {(url) => (
                    <div class="lightbox-player">
                        <iframe
                            class="lightbox-player-frame"
                            src={url()}
                            title={props.media.title}
                            sandbox={EMBED_SANDBOX}
                            allow="fullscreen"
                        />
                    </div>
                )}
            </Match>
        </Switch>
    );
}
