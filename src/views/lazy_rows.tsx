// A list that draws only the rows near the screen, for lists that may
// have thousands: Inbox, Recent conversations, all the topics of a
// channel in the left sidebar, the channels and user groups to browse
// and the tables of the settings. As the web app's ListWidget, it
// draws more rows as the user scrolls to them, and keeps those it has
// drawn, so that a row never loses the focus or an open menu. Unlike
// there, empty space stands in for the other rows, so that the
// scrollbar is right and a jump to the end draws only the rows there.
//
// Unlike virtua's lists, which the message feed uses, the rows stay
// ordinary children of their container, so these lists can be nested,
// as Inbox's topics are in channels and those in folders.

import "./lazy_rows.css";

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {
    For,
    Match,
    Show,
    Switch,
    createMemo,
    createSignal,
    flush,
    onCleanup,
    onSettled,
    untrack,
} from "solid-js";

// The rows that a list draws at first, before it knows where it is on
// the screen. More than fit on most screens.
const INITIAL_ROWS = 30;

// Marks the element that scrolls a view's lists.
const SCROLLER_SELECTOR = "[data-lazy-scroller]";

type RowKey = string | number;

type RowElement = "div" | "li" | "tr";

// A run of rows that are not drawn.
class Spacer {
    readonly key: string;
    readonly rows: readonly {key: RowKey; height: number}[];
    readonly height: number;

    constructor(rows: readonly {key: RowKey; height: number}[]) {
        // A run that changes gets a new element, which the observer
        // then reports on, however near the screen it already was.
        this.key = `spacer:${rows[0]!.key}:${rows.length}:${rows.at(-1)!.key}`;
        this.rows = rows;
        this.height = rows.reduce((sum, row) => sum + row.height, 0);
    }
}

// How to draw a spacer's rows between two heights on the screen, for
// draw_rows_near. Returns whether there were any.
type DrawRows = (top: number, bottom: number) => boolean;
const draw_rows_of_spacer = new WeakMap<Element, DrawRows>();

// Draws the rows within a distance above and below an element at
// once, for keys that move the focus further than the rows drawn
// ahead of scrolling.
export function draw_rows_near(container: Element, element: Element, distance: number): void {
    // Drawing a channel's group may bring spacers of its own.
    for (;;) {
        const rect = element.getBoundingClientRect();
        let drew = false;
        for (const spacer of container.querySelectorAll(".lazy-rows-spacer")) {
            const draw = draw_rows_of_spacer.get(spacer);
            if (draw?.(rect.top - distance, rect.bottom + distance) === true) {
                drew = true;
            }
        }
        if (!drew) {
            return;
        }
        flush();
    }
}

// The element that comes next after a spacer in the scroller, outside
// its list if the spacer ends that.
function element_after(spacer: Element, scroller: Element | null): Element | null {
    let element: Element | null = spacer;
    while (element !== null && element !== scroller) {
        if (element.nextElementSibling !== null) {
            return element.nextElementSibling;
        }
        element = element.parentElement;
    }
    return null;
}

function SpacerView(props: {
    spacer: Spacer;
    as: RowElement;
    on_mount: (element: HTMLElement) => () => void;
}): JSX.Element {
    let element: HTMLElement | undefined;
    onSettled(() => (element === undefined ? undefined : props.on_mount(element)));
    const set_element = (new_element: HTMLElement): void => {
        element = new_element;
    };
    const style = (): JSX.CSSProperties => ({"--lazy-spacer-rows": String(props.spacer.height)});
    return (
        <Switch
            fallback={
                <div
                    ref={set_element}
                    class="lazy-rows-spacer"
                    aria-hidden="true"
                    style={style()}
                />
            }
        >
            <Match when={props.as === "li"}>
                <li ref={set_element} class="lazy-rows-spacer" aria-hidden="true" style={style()} />
            </Match>
            <Match when={props.as === "tr"}>
                <tr ref={set_element} class="lazy-rows-spacer" aria-hidden="true" style={style()} />
                {/* Stands in for an even number of rows, so that the
                    stripes of the rows after it stay as they are. */}
                <Show when={props.spacer.rows.length % 2 === 0}>
                    <tr hidden />
                </Show>
            </Match>
        </Switch>
    );
}

export function LazyRows<T extends object>(props: {
    each: readonly T[];
    row_key: (row: T) => RowKey;
    // A row's height, for one that differs from --lazy-row-height, as
    // a multiple of it.
    row_height?: (row: T) => number;
    // A row to draw wherever it is, such as the current one.
    always_draw?: (row: T) => boolean;
    // The element of a list's rows.
    as?: RowElement;
    // Gets the row, and its place in the whole list, for the ARIA
    // attributes that tell it when some rows are not drawn.
    children: (row: Accessor<T>, index: Accessor<number>) => JSX.Element;
}): JSX.Element {
    // Without an IntersectionObserver, which only the unit tests lack,
    // every row is drawn.
    const lazy = typeof IntersectionObserver !== "undefined";
    const drawn = new Set<RowKey>();
    // Counts the changes to drawn that the memo below did not make.
    const [draws, set_draws] = createSignal(0);

    const indexes = createMemo(
        () => new Map(props.each.map((row, index) => [props.row_key(row), index])),
    );
    const entries = createMemo((): readonly (T | Spacer)[] => {
        if (!lazy) {
            return props.each;
        }
        draws();
        const result: (T | Spacer)[] = [];
        let undrawn: {key: RowKey; height: number}[] = [];
        let height_above = 0;
        for (const row of props.each) {
            const key = props.row_key(row);
            const height = props.row_height?.(row) ?? 1;
            if (height_above < INITIAL_ROWS || props.always_draw?.(row) === true) {
                drawn.add(key);
            }
            height_above += height;
            if (!drawn.has(key)) {
                undrawn.push({key, height});
                continue;
            }
            if (undrawn.length > 0) {
                result.push(new Spacer(undrawn));
                undrawn = [];
            }
            result.push(row);
        }
        if (undrawn.length > 0) {
            result.push(new Spacer(undrawn));
        }
        return result;
    });

    function draw_rows(element: Element, spacer: Spacer, top: number, bottom: number): boolean {
        const rect = element.getBoundingClientRect();
        const row_height = rect.height / spacer.height;
        let row_top = rect.top;
        let drew = false;
        for (const row of spacer.rows) {
            const row_bottom = row_top + row.height * row_height;
            if (row_bottom > top && row_top < bottom && !drawn.has(row.key)) {
                drawn.add(row.key);
                drew = true;
            }
            row_top = row_bottom;
        }
        if (drew) {
            set_draws((count) => count + 1);
        }
        return drew;
    }

    let observer: IntersectionObserver | undefined;
    onCleanup(() => {
        observer?.disconnect();
    });
    function on_spacers_near(near: readonly IntersectionObserverEntry[]): void {
        for (const {target, isIntersecting} of near) {
            if (isIntersecting) {
                const scroller = target.closest(SCROLLER_SELECTOR);
                const screen = scroller?.getBoundingClientRect();
                const top = screen?.top ?? 0;
                const bottom = screen?.bottom ?? window.innerHeight;
                const height = bottom - top;
                const after = element_after(target, scroller);
                const after_top = after?.getBoundingClientRect().top ?? bottom;
                draw_rows_of_spacer.get(target)?.(top - height, bottom + height);
                // The rows may be a little higher or lower than their
                // space was, which must not move what the user looks
                // at. Browsers see to that by themselves only in some
                // cases, such as not while the list is animated.
                if (scroller !== null && after !== null && after_top < bottom) {
                    flush();
                    const moved_by = after.getBoundingClientRect().top - after_top;
                    if (moved_by !== 0) {
                        scroller.scrollTop += moved_by;
                    }
                }
            }
        }
    }
    function observe(element: HTMLElement, spacer: Spacer): () => void {
        // Drawing a screen of rows once less than half of one is left
        // keeps ahead of scrolling, without drawing row by row.
        observer ??= new IntersectionObserver(on_spacers_near, {
            root: element.closest(SCROLLER_SELECTOR),
            rootMargin: "50% 0px",
        });
        draw_rows_of_spacer.set(element, (top, bottom) => draw_rows(element, spacer, top, bottom));
        observer.observe(element);
        return () => {
            observer?.unobserve(element);
        };
    }

    return (
        <For
            each={entries()}
            keyed={(entry) => (entry instanceof Spacer ? entry.key : props.row_key(entry))}
        >
            {(entry) => {
                const first = untrack(entry);
                if (first instanceof Spacer) {
                    return (
                        <SpacerView
                            spacer={first}
                            as={props.as ?? "div"}
                            on_mount={(element) => observe(element, first)}
                        />
                    );
                }
                // A key belongs either to a row or to a spacer, so the
                // entry stays a row.
                const row = createMemo((previous: T | undefined): T => {
                    const current = entry();
                    return current instanceof Spacer ? (previous ?? first) : current;
                });
                return props.children(row, () => indexes().get(props.row_key(row())) ?? -1);
            }}
        </For>
    );
}
