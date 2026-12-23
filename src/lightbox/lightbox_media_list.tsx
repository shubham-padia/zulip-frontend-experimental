// The previews of all media in the view, to go to any of them.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";

import type {LightboxMedia} from "./lightbox_media.ts";

export function LightboxMediaList(props: {
    media: LightboxMedia[];
    index: number;
    on_choose: (index: number) => void;
}): JSX.Element {
    return (
        <div
            class="lightbox-media-list"
            role="group"
            aria-label={$t({defaultMessage: "Media in this view"})}
        >
            <For each={props.media}>
                {(item, item_index) => (
                    <button
                        type="button"
                        class={[
                            "lightbox-media-list-item",
                            {
                                "lightbox-media-list-item-selected": item_index() === props.index,
                            },
                        ]}
                        aria-label={item.title}
                        aria-current={item_index() === props.index ? "true" : undefined}
                        onClick={() => {
                            props.on_choose(item_index());
                        }}
                    >
                        <Show
                            when={item.preview_src}
                            fallback={
                                <Show when={item.preview_video_src}>
                                    {(src) => (
                                        <video
                                            class="lightbox-media-list-image"
                                            src={src()}
                                            preload="metadata"
                                            muted
                                        />
                                    )}
                                </Show>
                            }
                        >
                            {(src) => <img class="lightbox-media-list-image" src={src()} alt="" />}
                        </Show>
                    </button>
                )}
            </For>
        </div>
    );
}
