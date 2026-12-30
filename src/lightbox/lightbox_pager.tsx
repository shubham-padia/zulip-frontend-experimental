// The way to the previous and the next image or video: arrows at the
// sides of a wide window, and a row with a dot for each on a phone.
// The foot tells screen readers the position.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronLeftIcon, ChevronRightIcon} from "../icons.tsx";

import {LightboxButton} from "./lightbox_button.tsx";

// More dots than these are hard to count.
const MAX_DOTS = 8;

export function lightbox_position(index: number, count: number): string {
    return $t({defaultMessage: "{position} of {count}"}, {position: index + 1, count});
}

export function LightboxPager(props: {
    index: number;
    count: number;
    on_choose: (index: number) => void;
}): JSX.Element {
    return (
        <div class="lightbox-pager">
            <LightboxButton
                class="lightbox-arrow lightbox-arrow-prev"
                label={$t({defaultMessage: "Previous"})}
                icon={ChevronLeftIcon}
                disabled={props.index === 0}
                on_click={() => {
                    props.on_choose(props.index - 1);
                }}
            />
            <Show
                when={props.count <= MAX_DOTS}
                fallback={
                    <span class="lightbox-pager-position" aria-hidden="true">
                        {lightbox_position(props.index, props.count)}
                    </span>
                }
            >
                <span class="lightbox-dots" aria-hidden="true">
                    <For each={Array.from({length: props.count}, (_, dot) => dot)}>
                        {(dot) => (
                            <span
                                class={[
                                    "lightbox-dot",
                                    {"lightbox-dot-current": dot === props.index},
                                ]}
                            />
                        )}
                    </For>
                </span>
            </Show>
            <LightboxButton
                class="lightbox-arrow lightbox-arrow-next"
                label={$t({defaultMessage: "Next"})}
                icon={ChevronRightIcon}
                disabled={props.index === props.count - 1}
                on_click={() => {
                    props.on_choose(props.index + 1);
                }}
            />
        </div>
    );
}
