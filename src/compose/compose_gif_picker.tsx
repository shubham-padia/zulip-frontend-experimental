// The compose box's "Add GIF" button, as zulip/zulip's
// gif_picker_ui.ts (Apache-2.0). It shows only when the server has a
// GIF provider and the organization allows GIFs. It opens a picker
// over the page with the provider's featured GIFs, which a search
// replaces; more load as the grid scrolls. Choosing a GIF inserts a
// link to it, as [](url) on a line of its own, which the server
// previews as an image.

import "./compose_gif_picker.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Match, Show, Switch, createEffect, createSignal, onCleanup, onSettled} from "solid-js";

import {FilterField} from "../controls/filter_field.tsx";
import {ResizeHandles} from "../controls/resize_handles.tsx";
import {$t, intl} from "../i18n.ts";
import {GifIcon} from "../icons.tsx";
import {Modal} from "../layout/modal.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import {use_app} from "../state/app_context.ts";
import type {GifProvider} from "../state/types.ts";

import type {Gif, GifRating} from "./gif_network.ts";
import {enabled_gif_provider, fetch_gif_page, gif_rating} from "./gif_network.ts";

// As the web app's debounce of the search field.
const search_delay_ms = 300;

// The syntax a chosen GIF inserts, as the web app's handle_gif_click.
export function gif_syntax(gif: Gif): string {
    return `[](${gif.insert_url})`;
}

function search_placeholder(provider: GifProvider): string {
    if (provider.name === "tenor") {
        return $t({defaultMessage: "Search Tenor"});
    }
    if (provider.name === "klipy") {
        return $t({defaultMessage: "Search KLIPY"});
    }
    return $t({defaultMessage: "Filter"});
}

// The GIFs in the first row of a grid: those at the first one's top,
// since the number of columns follows the picker's width.
function gifs_per_row(grid: HTMLElement): number {
    const gifs = [...grid.querySelectorAll<HTMLElement>(".gif-picker-gif")];
    const first_top = gifs[0]?.getBoundingClientRect().top;
    const count = gifs.findIndex((gif) => gif.getBoundingClientRect().top !== first_top);
    return count === -1 ? gifs.length : count;
}

type LoadState = "loading" | "loaded" | "failed";

function GifPicker(props: {
    provider: GifProvider;
    rating: GifRating;
    on_choose: (gif: Gif) => void;
    on_close: () => void;
}): JSX.Element {
    const [gifs, set_gifs] = createSignal<Gif[]>([]);
    const [search_text, set_search_text] = createSignal("");
    const [load_state, set_load_state] = createSignal<LoadState>("loading");
    let search_input: HTMLInputElement | undefined;
    let grid: HTMLDivElement | undefined;
    let sentinel: HTMLDivElement | undefined;
    let picker: HTMLDialogElement | undefined;
    let observer: IntersectionObserver | undefined;
    // The search the grid shows, and where its next page starts;
    // undefined after the last page.
    let query = "";
    let next_position: string | undefined;
    let loading_more = false;
    let controller: AbortController | undefined;
    let search_timer: ReturnType<typeof setTimeout> | undefined;

    async function load(next_page: boolean): Promise<void> {
        if (next_page && (loading_more || next_position === undefined)) {
            return;
        }
        controller?.abort();
        const current = new AbortController();
        controller = current;
        loading_more = next_page;
        if (!next_page) {
            set_load_state("loading");
        }
        try {
            const page = await fetch_gif_page(
                props.provider,
                {
                    query,
                    position: next_page ? next_position : undefined,
                    rating: props.rating,
                    language: intl.locale,
                },
                current.signal,
            );
            if (current.signal.aborted) {
                return;
            }
            next_position = page.next_position;
            set_gifs((shown) => (next_page ? [...shown, ...page.gifs] : page.gifs));
            set_load_state("loaded");
            if (!next_page) {
                grid?.scrollTo({top: 0});
            }
        } catch {
            if (!current.signal.aborted) {
                set_load_state("failed");
            }
        } finally {
            if (controller === current) {
                loading_more = false;
            }
        }
    }

    function search(value: string): void {
        clearTimeout(search_timer);
        search_timer = setTimeout(() => {
            if (value.trim() === query) {
                return;
            }
            query = value.trim();
            next_position = undefined;
            void load(false);
        }, search_delay_ms);
    }

    function focus_gif(index: number): void {
        const targets = grid?.querySelectorAll<HTMLElement>(".gif-picker-gif");
        const target = targets?.[index];
        if (target === undefined) {
            // Past the first or last row, as in the web app.
            search_input?.focus();
        } else {
            target.focus();
        }
    }

    function on_gif_keydown(event: KeyboardEvent, index: number): void {
        if (/^[a-z0-9]$/i.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
            // Typing goes on with the search.
            search_input?.focus();
            return;
        }
        const per_row = grid === undefined ? 1 : Math.max(1, gifs_per_row(grid));
        const steps: Record<string, number> = {
            ArrowRight: 1,
            ArrowLeft: -1,
            ArrowDown: per_row,
            ArrowUp: -per_row,
        };
        const step = steps[reading_order_key(event.key)];
        if (step !== undefined) {
            event.preventDefault();
            focus_gif(index + step);
        }
    }

    onSettled(() => {
        void load(false);
        if (typeof IntersectionObserver !== "undefined" && sentinel !== undefined) {
            observer = new IntersectionObserver(
                (entries) => {
                    if (
                        entries.some((entry) => entry.isIntersecting) &&
                        load_state() === "loaded"
                    ) {
                        void load(true);
                    }
                },
                {root: grid ?? null, rootMargin: "200px"},
            );
            observer.observe(sentinel);
        }
        return () => {
            observer?.disconnect();
        };
    });

    // The observer tells only of changes, so it is asked again after
    // each page, which may have left room for another one.
    createEffect(
        () => gifs(),
        () => {
            if (observer !== undefined && sentinel !== undefined) {
                observer.unobserve(sentinel);
                observer.observe(sentinel);
            }
        },
    );

    onCleanup(() => {
        clearTimeout(search_timer);
        controller?.abort();
    });

    return (
        <Modal
            class="gif-picker"
            label={$t({defaultMessage: "Add GIF"})}
            on_open={(dialog) => {
                picker = dialog;
                search_input?.focus();
            }}
            on_close={props.on_close}
            on_key_down={(event) => {
                // Esc closes the picker, not the compose box.
                if (event.key === "Escape") {
                    event.stopPropagation();
                }
            }}
        >
            <div
                class="gif-picker-search"
                onKeyDown={(event) => {
                    if (event.key === "ArrowDown") {
                        event.preventDefault();
                        focus_gif(0);
                    }
                }}
            >
                <FilterField
                    input_class="gif-picker-search-input"
                    value={search_text()}
                    placeholder={search_placeholder(props.provider)}
                    label={search_placeholder(props.provider)}
                    input_ref={(element) => {
                        search_input = element;
                    }}
                    on_input={(value) => {
                        set_search_text(value);
                        search(value);
                    }}
                />
            </div>
            <div
                ref={(element) => {
                    grid = element;
                }}
                class="gif-picker-scroll"
            >
                <Switch>
                    <Match when={load_state() === "failed" && gifs().length === 0}>
                        <p class="gif-picker-message" role="alert">
                            {$t({defaultMessage: "Could not load GIFs."})}
                        </p>
                    </Match>
                    <Match when={load_state() === "loaded" && gifs().length === 0}>
                        <p class="gif-picker-message">{$t({defaultMessage: "No results."})}</p>
                    </Match>
                </Switch>
                <div
                    class="gif-picker-grid"
                    aria-busy={load_state() === "loading" ? "true" : "false"}
                >
                    <For each={gifs()}>
                        {(gif, index) => (
                            <button
                                type="button"
                                class="gif-picker-gif"
                                onClick={() => {
                                    props.on_choose(gif);
                                }}
                                onKeyDown={(event) => {
                                    on_gif_keydown(event, index());
                                }}
                            >
                                <img
                                    class="gif-picker-image"
                                    src={gif.preview_url}
                                    alt={$t({defaultMessage: "GIF"})}
                                    loading="lazy"
                                />
                            </button>
                        )}
                    </For>
                </div>
                <div
                    ref={(element) => {
                        sentinel = element;
                    }}
                    class="gif-picker-sentinel"
                />
            </div>
            <Show when={props.provider.name === "giphy"}>
                {/* GIPHY requires its attribution in the picker. */}
                <p class="gif-picker-attribution">{$t({defaultMessage: "Powered by GIPHY"})}</p>
            </Show>
            <ResizeHandles box={() => picker} />
        </Modal>
    );
}

export function ComposeGifButton(props: {
    disabled: boolean;
    // Inserts a block at the cursor, with this many new lines around
    // it.
    insert_block: (syntax: string, padding_newlines: number) => void;
    focus: () => void;
}): JSX.Element {
    const {state} = use_app();
    const [open, set_open] = createSignal(false);

    return (
        <Show when={enabled_gif_provider(state.realm)}>
            {(provider) => (
                <>
                    <button
                        type="button"
                        class="compose-toolbar-button compose-gif-button"
                        aria-label={$t({defaultMessage: "Add GIF"})}
                        data-tooltip={$t({defaultMessage: "Add GIF"})}
                        aria-haspopup="dialog"
                        disabled={props.disabled}
                        onClick={() => {
                            set_open(true);
                        }}
                    >
                        <GifIcon class="compose-toolbar-icon" />
                    </button>
                    <Show when={open()}>
                        <Portal>
                            <GifPicker
                                provider={provider()}
                                rating={gif_rating(state.realm) ?? "g"}
                                on_choose={(gif) => {
                                    set_open(false);
                                    props.insert_block(gif_syntax(gif), 1);
                                }}
                                on_close={() => {
                                    set_open(false);
                                    props.focus();
                                }}
                            />
                        </Portal>
                    </Show>
                </>
            )}
        </Show>
    );
}
