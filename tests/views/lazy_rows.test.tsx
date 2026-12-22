import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {LazyRows, draw_rows_near} from "../../src/views/lazy_rows.tsx";

type Row = {id: number; height?: number};

const ROW_HEIGHT = 10;
const SCREEN = {top: 0, bottom: 100};

let container: HTMLElement;
let dispose: (() => void) | undefined;
let report: ((element: Element) => void) | undefined;
let observed: Set<Element>;
let scroll_top = 0;
// The rows' real height, which spacers do not know.
let row_height = ROW_HEIGHT;

function height_of(element: Element): number {
    return element instanceof HTMLElement && element.classList.contains("lazy-rows-spacer")
        ? Number(element.style.getPropertyValue("--lazy-spacer-rows")) * ROW_HEIGHT
        : row_height;
}

// jsdom does not lay out: rows and spacers stack from the top.
function stub_layout(): void {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
        this: Element,
    ) {
        if (this === container) {
            return new DOMRect(0, SCREEN.top, 100, SCREEN.bottom - SCREEN.top);
        }
        let top = -scroll_top;
        for (const element of container.children) {
            if (element === this) {
                break;
            }
            top += height_of(element);
        }
        return new DOMRect(0, top, 100, height_of(this));
    });
}

beforeEach(() => {
    container = document.createElement("div");
    container.dataset["lazyScroller"] = "";
    document.body.append(container);
    scroll_top = 0;
    row_height = ROW_HEIGHT;
    observed = new Set();
    vi.stubGlobal(
        "IntersectionObserver",
        class {
            constructor(on_change: (entries: Partial<IntersectionObserverEntry>[]) => void) {
                report = (target) => {
                    on_change([{target, isIntersecting: true}]);
                    flush();
                };
            }

            observe(element: Element): void {
                observed.add(element);
            }

            unobserve(element: Element): void {
                observed.delete(element);
            }

            disconnect(): void {
                observed.clear();
            }
        },
    );
    stub_layout();
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function make_rows(count: number, first = 0): Row[] {
    return Array.from({length: count}, (_, index) => ({id: first + index}));
}

function render_rows(
    initial: Row[],
    options: {always_draw?: (row: Row) => boolean} = {},
): (rows: Row[]) => void {
    const [rows, set_rows] = createSignal(initial);
    dispose = render(
        () => (
            <LazyRows
                each={rows()}
                row_key={(row) => row.id}
                row_height={(row) => row.height ?? 1}
                always_draw={options.always_draw ?? (() => false)}
            >
                {(row, index) => (
                    <button type="button" class="row" data-index={index()}>
                        {row().id}
                    </button>
                )}
            </LazyRows>
        ),
        container,
    );
    flush();
    return (new_rows) => {
        set_rows(new_rows);
        flush();
    };
}

function drawn(): number[] {
    return [...container.querySelectorAll(".row")].map((row) => Number(row.textContent));
}

function spacers(): HTMLElement[] {
    return [...container.querySelectorAll<HTMLElement>(".lazy-rows-spacer")];
}

function range(first: number, last: number): number[] {
    return Array.from({length: last - first + 1}, (_, index) => first + index);
}

describe("LazyRows", () => {
    it("draws every row of a short list", () => {
        render_rows(make_rows(30));
        expect(drawn()).toEqual(range(0, 29));
        expect(spacers()).toEqual([]);
    });

    it("draws the first rows of a long list, and space for the others", () => {
        render_rows(make_rows(1000));
        expect(drawn()).toEqual(range(0, 29));
        expect(spacers().map((spacer) => height_of(spacer))).toEqual([970 * ROW_HEIGHT]);
        expect(spacers()[0]!.getAttribute("aria-hidden")).toBe("true");
    });

    it("counts the height of tall rows", () => {
        render_rows([
            {id: 0, height: 25},
            {id: 1, height: 25},
            {id: 2, height: 25},
        ]);
        expect(drawn()).toEqual([0, 1]);
        expect(height_of(spacers()[0]!)).toBe(25 * ROW_HEIGHT);
    });

    it("draws only the rows that a jump goes to", () => {
        render_rows(make_rows(1000));
        scroll_top = 5000;
        report!(spacers()[0]!);
        // A screen of 10 rows, and as many above and below it.
        expect(drawn()).toEqual([...range(0, 29), ...range(490, 519)]);
        expect(spacers().map((spacer) => height_of(spacer) / ROW_HEIGHT)).toEqual([460, 480]);
        // The new spacers are watched, and the old one is not.
        expect(observed).toEqual(new Set(spacers()));
        const row = [...container.querySelectorAll<HTMLElement>(".row")].at(-1)!;
        expect(row.dataset["index"]).toBe("519");
    });

    it("keeps the rows below in place when the drawn ones are higher than their space", () => {
        render_rows(make_rows(1000), {always_draw: (row) => row.id === 700});
        scroll_top = 6970;
        container.scrollTop = scroll_top;
        row_height = 12;
        report!(spacers()[0]!);
        // The 19 rows from 681 on are each 2px higher.
        expect(drawn()).toEqual([...range(0, 29), ...range(681, 700)]);
        expect(container.scrollTop).toBe(scroll_top + 19 * 2);
    });

    it("keeps a row's element, and its focus, when rows come before it", () => {
        const set_rows = render_rows(make_rows(1000));
        const row = [...container.querySelectorAll<HTMLElement>(".row")].at(-1)!;
        row.focus();
        set_rows([...make_rows(40, 2000), ...make_rows(1000)]);
        expect(document.activeElement).toBe(row);
        expect(row.textContent).toBe("29");
        expect(row.dataset["index"]).toBe("69");
        expect(drawn()).toEqual([...range(2000, 2029), ...range(0, 29)]);
    });

    it("draws a row that is always drawn, wherever it is", () => {
        render_rows(make_rows(1000), {always_draw: (row) => row.id === 700});
        expect(drawn()).toEqual([...range(0, 29), 700]);
    });

    it("draws the rows near an element at once", () => {
        render_rows(make_rows(1000));
        const last = [...container.querySelectorAll(".row")].at(-1)!;
        draw_rows_near(container, last, 100);
        expect(drawn()).toEqual(range(0, 39));
        // Nothing more is near.
        draw_rows_near(container, last, 100);
        expect(drawn()).toEqual(range(0, 39));
    });

    it("keeps the stripes of a table's rows", () => {
        dispose = render(
            () => (
                <table>
                    <tbody>
                        <LazyRows
                            as="tr"
                            each={make_rows(1000)}
                            row_key={(row) => row.id}
                            always_draw={(row) => row.id === 100 || row.id === 201}
                        >
                            {(row) => (
                                <tr class="row">
                                    <td>{row().id}</td>
                                </tr>
                            )}
                        </LazyRows>
                    </tbody>
                </table>
            ),
            container,
        );
        flush();
        expect(spacers().map((spacer) => spacer.localName)).toEqual(["tr", "tr", "tr"]);
        const even = [...container.querySelectorAll(".row:nth-child(even)")];
        expect(even.map((row) => Number(row.textContent) % 2)).toEqual(even.map(() => 1));
        expect(even.map((row) => row.textContent)).toContain("201");
    });

    it("draws every row where the browser can't watch them", () => {
        vi.stubGlobal("IntersectionObserver", undefined);
        render_rows(make_rows(100));
        expect(drawn()).toEqual(range(0, 99));
    });
});
