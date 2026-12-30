// The lightbox: a full-window viewer for the images and videos of
// messages, as in zulip/zulip's web/src/lightbox.ts (Apache-2.0), on
// the navy of the app's frame. It is a modal <dialog>, so focus stays
// inside it and returns to the message when it closes.

import "./lightbox.css";

import type {JSX} from "@solidjs/web";
import {render} from "@solidjs/web";
import {Show, createMemo, createSignal, flush, onSettled} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {create_backdrop_click} from "../layout/backdrop_click.ts";
import {is_page_rtl, reading_order_key} from "../layout/page_direction.ts";
import {on_leave_view} from "../routing/on_leave_view.ts";
import type {AppContextValue} from "../state/app_context.ts";
import {AppContext, use_app} from "../state/app_context.ts";

import {LightboxFoot} from "./lightbox_foot.tsx";
import type {LightboxMedia} from "./lightbox_media.ts";
import {LightboxMediaView} from "./lightbox_media_view.tsx";
import {message_of_media, reply_to_message} from "./lightbox_message.ts";
import {LightboxPager} from "./lightbox_pager.tsx";
import {ZOOM_STEP, create_pan_zoom} from "./pan_zoom.ts";

export type LightboxOptions = {
    media: LightboxMedia[];
    index: number;
};

export function Lightbox(props: LightboxOptions & {on_close: () => void}): JSX.Element {
    const {state} = use_app();
    const [index, set_index] = createSignal(props.index);
    const pan_zoom = create_pan_zoom((direction) => {
        const is_next = (direction === "left") !== is_page_rtl();
        show(index() + (is_next ? 1 : -1));
    });
    let dialog: HTMLDialogElement | undefined;
    // The full-size image, once it has loaded.
    const [loaded_src, set_loaded_src] = createSignal<string | undefined>();
    const [failed_media, set_failed_media] = createSignal<LightboxMedia | undefined>();

    const current = createMemo(() => props.media[index()]);
    const message = createMemo(() => {
        const media = current();
        return media === undefined ? undefined : message_of_media(media, state);
    });
    const [menu_open, set_menu_open] = createSignal(false);

    function load_full_size(media: LightboxMedia): void {
        if (media.kind !== "image") {
            return;
        }
        const image = new Image();
        image.addEventListener("load", () => {
            if (current() === media) {
                set_loaded_src(media.full_src);
            }
        });
        image.addEventListener("error", () => {
            // The preview of the image stays, if there is one.
            if (
                current() === media &&
                (media.preview_src === undefined ||
                    media.element.classList.contains("media-failed"))
            ) {
                set_failed_media(media);
            }
        });
        image.src = media.full_src;
    }

    function show(new_index: number): void {
        const media = props.media[new_index];
        if (media === undefined) {
            return;
        }
        set_index(new_index);
        set_loaded_src(undefined);
        set_failed_media(undefined);
        pan_zoom.reset();
        load_full_size(media);
    }

    function retry(media: LightboxMedia): void {
        set_failed_media(undefined);
        load_full_size(media);
    }

    // A button may go or stop working as it is used, and the focus with
    // it.
    function keep_focus(): void {
        flush();
        const active = document.activeElement;
        if (
            dialog?.open === true &&
            (!dialog.contains(active) || active?.matches(":disabled") === true)
        ) {
            dialog.querySelector<HTMLElement>(".lightbox-close")?.focus();
        }
    }

    function close(): void {
        dialog?.close();
    }

    on_leave_view(close);

    function open_original(): void {
        const media = current();
        if (media === undefined) {
            return;
        }
        window.open(media.url, "_blank", "noopener,noreferrer");
    }

    function reply(): void {
        const replied_to = message();
        if (replied_to !== undefined) {
            close();
            reply_to_message(replied_to, state);
        }
    }

    // The lightbox's keys, as in Zulip's hotkey.ts, go to it before
    // any other handler while it is open.
    use_hotkeys({
        keys: ["ArrowLeft", "ArrowRight", "Shift+Z", "+", "Z", "-", "V", "Shift+V"],
        priority: hotkey_priority.overlay,
        overlay: () => dialog,
        run(key) {
            // The menu has the keys.
            if (menu_open()) {
                return false;
            }
            switch (reading_order_key(key)) {
                case "ArrowLeft":
                    show(index() - 1);
                    break;
                case "ArrowRight":
                    show(index() + 1);
                    break;
                case "Shift+Z":
                case "+":
                    pan_zoom.zoom_by(ZOOM_STEP);
                    break;
                case "Z":
                case "-":
                    pan_zoom.zoom_by(1 / ZOOM_STEP);
                    break;
                default:
                    close();
            }
            keep_focus();
            return true;
        },
    });

    // Outside the media and controls.
    const backdrop_click = create_backdrop_click(
        close,
        ({target}) =>
            target === dialog ||
            (target instanceof Element &&
                (target.matches(".lightbox-stage, .lightbox-pager") ||
                    // Beside the image, unless a drag moved it.
                    (target.matches(".lightbox-image-frame") && pan_zoom.is_reset()))),
    );

    onSettled(() => {
        if (typeof dialog?.showModal === "function") {
            dialog.showModal();
        }
        const media = current();
        if (media !== undefined) {
            load_full_size(media);
        }
    });

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="lightbox"
            aria-label={$t({defaultMessage: "Media viewer"})}
            onClose={() => {
                props.on_close();
            }}
            onPointerDown={backdrop_click.onPointerDown}
            onPointerUp={backdrop_click.onPointerUp}
            onClick={(event) => {
                backdrop_click.onClick(event);
                keep_focus();
            }}
        >
            <Show when={current()}>
                {(media) => (
                    <>
                        <div class="lightbox-stage">
                            <LightboxMediaView
                                media={media()}
                                loaded_src={loaded_src()}
                                failed={failed_media() === media()}
                                on_video_error={() => {
                                    set_failed_media(media());
                                }}
                                on_retry={() => {
                                    retry(media());
                                }}
                                pan_zoom={pan_zoom}
                            />
                        </div>
                        <Show when={props.media.length > 1}>
                            <LightboxPager
                                index={index()}
                                count={props.media.length}
                                on_choose={show}
                            />
                        </Show>
                        <LightboxFoot
                            media={media()}
                            message={message()}
                            index={index()}
                            count={props.media.length}
                            failed={failed_media() === media()}
                            pan_zoom={pan_zoom}
                            menu_open={menu_open()}
                            on_menu_toggle={set_menu_open}
                            on_open={open_original}
                            on_reply={reply}
                            on_close={close}
                        />
                    </>
                )}
            </Show>
        </dialog>
    );
}

// Opens the lightbox over the whole app. It renders apart from the
// app's tree and goes away when closed.
export function open_lightbox(options: LightboxOptions, app: AppContextValue): void {
    const container = document.createElement("div");
    document.body.append(container);
    const dispose = render(
        () => (
            <AppContext value={app}>
                <Lightbox
                    {...options}
                    on_close={() => {
                        queueMicrotask(() => {
                            dispose();
                            container.remove();
                        });
                    }}
                />
            </AppContext>
        ),
        container,
    );
    flush();
}
