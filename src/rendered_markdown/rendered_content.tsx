import type {JSX} from "@solidjs/web";
import {createEffect, createMemo} from "solid-js";

import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {postprocess_content, toggle_spoiler, upload_path} from "./postprocess_content.ts";
import type {UploadImage} from "./postprocess_content.ts";
import "./rendered_markdown.css";

// A message's server-rendered content. This is the one place the
// client inserts HTML it did not build itself.
export function RenderedContent(props: {message: Message}): JSX.Element {
    const {state, actions} = use_app();

    async function load_image({img, path}: UploadImage, is_current: () => boolean): Promise<void> {
        try {
            const url = await actions.get_upload_url(path);
            if (is_current()) {
                img.src = url;
                img.classList.remove("upload-image-loading");
            }
        } catch {
            img.classList.replace("upload-image-loading", "upload-image-failed");
        }
    }

    async function open_upload(path: string): Promise<void> {
        const url = await actions.get_upload_url(path);
        window.open(url, "_blank", "noopener,noreferrer");
    }

    function on_click(event: MouseEvent): void {
        if (!(event.target instanceof Element)) {
            return;
        }
        if (toggle_spoiler(event.target)) {
            event.preventDefault();
            return;
        }
        // Uploads open through a temporary URL, since a plain link
        // carries no credentials.
        const href = event.target.closest("a")?.getAttribute("href");
        const path = href === null || href === undefined ? undefined : upload_path(href);
        if (path !== undefined) {
            event.preventDefault();
            void open_upload(path);
        }
    }

    const processed = createMemo(() =>
        postprocess_content(props.message.content, {
            current_user_id: state.current_user_id,
            is_mentioned: props.message.is_mentioned,
            user_full_name: (user_id) => state.users[user_id]?.full_name,
            channel_color: (channel_id) => state.channels[channel_id]?.color,
        }),
    );

    const element = createMemo(() => {
        const div = document.createElement("div");
        div.className = "rendered-markdown message-content";
        div.addEventListener("click", on_click);
        div.append(processed().fragment);
        return div;
    });

    createEffect(
        () => processed().upload_images,
        (upload_images) => {
            const status = {current: true};
            const is_current = (): boolean => status.current;
            for (const image of upload_images) {
                void load_image(image, is_current);
            }
            return () => {
                status.current = false;
            };
        },
    );

    return <>{element()}</>;
}
