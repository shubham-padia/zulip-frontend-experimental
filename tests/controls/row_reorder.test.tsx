import {For, createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {create_row_reorder, move_id} from "../../src/controls/row_reorder.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

describe("move_id", () => {
    it("moves an id to an index among the others", () => {
        expect(move_id([1, 2, 3], 1, 2)).toEqual([2, 3, 1]);
        expect(move_id([1, 2, 3], 3, 0)).toEqual([3, 1, 2]);
        expect(move_id([1, 2, 3], 2, -1)).toEqual([2, 1, 3]);
        expect(move_id([1, 2, 3], 2, 9)).toEqual([1, 3, 2]);
    });
});

describe("create_row_reorder", () => {
    it("moves a row with the arrow keys, but not past either end", () => {
        const on_reorder = vi.fn();
        rendered = render_with_app(() => {
            const reorder = create_row_reorder({ids: () => [1, 2], on_reorder});
            return (
                <table>
                    <tbody>
                        <tr>
                            <td>
                                <reorder.Handle id={1} label="Move" />
                            </td>
                        </tr>
                    </tbody>
                </table>
            );
        });
        const handle = rendered.container.querySelector<HTMLButtonElement>(".row-move-handle")!;
        handle.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowUp", bubbles: true}));
        expect(on_reorder).not.toHaveBeenCalled();
        handle.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        expect(on_reorder).toHaveBeenCalledWith([2, 1]);
    });

    it("shows the new order until it turns out not to be saved", async () => {
        const saving = Promise.withResolvers<boolean>();
        rendered = render_with_app(() => {
            const reorder = create_row_reorder({
                ids: () => ["a", "b"],
                on_reorder: async () => saving.promise,
            });
            return (
                <>
                    <output>{reorder.order().join(" ")}</output>
                    <reorder.Handle id="a" label="Move" />
                </>
            );
        });
        const order = rendered.container.querySelector("output")!;
        const handle = rendered.container.querySelector(".row-move-handle")!;
        handle.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        flush();
        expect(order.textContent).toBe("b a");
        saving.resolve(false);
        await vi.waitFor(() => {
            flush();
            expect(order.textContent).toBe("a b");
        });
    });

    it("forgets a dragged row that someone else deletes", () => {
        const on_reorder = vi.fn();
        const [ids, set_ids] = createSignal([1, 2, 3]);
        rendered = render_with_app(() => {
            const reorder = create_row_reorder({ids, on_reorder});
            return (
                <ul>
                    <For each={reorder.order()}>
                        {(id) => (
                            <li id={`row-${id}`} {...reorder.row_props(id)}>
                                <reorder.Handle id={id} label="Move" />
                            </li>
                        )}
                    </For>
                </ul>
            );
        });
        const {container} = rendered;
        container
            .querySelector(":scope #row-3 .row-move-handle")!
            .dispatchEvent(
                Object.assign(new Event("dragstart", {bubbles: true}), {dataTransfer: null}),
            );
        set_ids([1, 2]);
        flush();
        const over = new MouseEvent("dragover", {bubbles: true, cancelable: true});
        container.querySelector("#row-1")!.dispatchEvent(over);
        flush();
        expect(over.defaultPrevented).toBe(false);
        container.querySelector("#row-1")!.dispatchEvent(new Event("drop", {bubbles: true}));
        expect(on_reorder).not.toHaveBeenCalled();
    });

    it.each(["ltr", "rtl"] as const)("drops a row beside another in a %s strip", (direction) => {
        const on_reorder = vi.fn(() => true);
        rendered = render_with_app(() => {
            const reorder = create_row_reorder({
                ids: () => [1, 2, 3],
                is_horizontal: () => true,
                on_reorder,
            });
            return (
                <ul dir={direction}>
                    <For each={reorder.order()}>
                        {(id) => (
                            <li id={`row-${id}`} {...reorder.row_props(id)}>
                                <reorder.Handle id={id} label="Move" />
                            </li>
                        )}
                    </For>
                </ul>
            );
        });
        const {container} = rendered;
        const row = (id: number): HTMLElement => container.querySelector(`#row-${id}`)!;
        const order = (): string[] => [...container.querySelectorAll("li")].map((item) => item.id);
        row(2).getBoundingClientRect = () => new DOMRect(100, 0, 100, 40);
        const drag_over = (clientX: number): void => {
            row(2).dispatchEvent(
                new MouseEvent("dragover", {clientX, bubbles: true, cancelable: true}),
            );
            flush();
        };
        row(1)
            .querySelector(".row-move-handle")!
            .dispatchEvent(
                Object.assign(new Event("dragstart", {bubbles: true}), {dataTransfer: null}),
            );
        flush();
        expect(
            [...container.querySelectorAll("[data-movable-row='dragged']")].map((item) => item.id),
        ).toEqual(["row-1"]);
        const [before, after] = direction === "rtl" ? [190, 110] : [110, 190];
        drag_over(before);
        expect(order()).toEqual(["row-1", "row-2", "row-3"]);
        drag_over(after);
        expect(order()).toEqual(["row-2", "row-1", "row-3"]);
        row(2).dispatchEvent(new Event("drop", {bubbles: true, cancelable: true}));
        flush();
        expect(container.querySelector("[data-movable-row='dragged']")).toBeNull();
        expect(on_reorder).toHaveBeenCalledExactlyOnceWith([2, 1, 3]);
    });

    it("drops a row between two others, or keeps the order outside the list", () => {
        const on_reorder = vi.fn(() => true);
        rendered = render_with_app(() => {
            const reorder = create_row_reorder({ids: () => [1, 2, 3], on_reorder});
            return (
                <ul>
                    <For each={reorder.order()}>
                        {(id) => (
                            <li id={`row-${id}`} {...reorder.row_props(id)}>
                                <reorder.Handle id={id} label="Move" />
                            </li>
                        )}
                    </For>
                </ul>
            );
        });
        const {container} = rendered;
        const list = container.querySelector("ul")!;
        const order = (): string[] => [...container.querySelectorAll("li")].map((item) => item.id);
        const setDragImage = vi.fn();
        const send = (type: string, target: Element): Event => {
            const event = Object.assign(
                new MouseEvent(type, {clientY: 30, bubbles: true, cancelable: true}),
                {dataTransfer: {setData: vi.fn(), setDragImage}},
            );
            target.dispatchEvent(event);
            flush();
            return event;
        };
        const drag_over_next = (): void => {
            send("dragstart", container.querySelector(":scope #row-1 .row-move-handle")!);
            const next = container.querySelector("#row-2")!;
            next.getBoundingClientRect = () => new DOMRect(0, 0, 100, 40);
            send("dragover", next);
        };
        expect(send("dragover", list).defaultPrevented).toBe(false);

        drag_over_next();
        // The row in the list is the only picture of it.
        expect(setDragImage).toHaveBeenCalledWith(expect.any(HTMLImageElement), 0, 0);
        expect(order()).toEqual(["row-2", "row-1", "row-3"]);
        send("dragend", container.querySelector(":scope #row-1 .row-move-handle")!);
        expect(order()).toEqual(["row-1", "row-2", "row-3"]);
        expect(on_reorder).not.toHaveBeenCalled();

        drag_over_next();
        expect(send("dragover", list).defaultPrevented).toBe(true);
        send("drop", list);
        send("dragend", container.querySelector(":scope #row-1 .row-move-handle")!);
        expect(on_reorder).toHaveBeenCalledExactlyOnceWith([2, 1, 3]);
        expect(order()).toEqual(["row-2", "row-1", "row-3"]);
        // A later drop of something else is not the list's.
        expect(send("drop", list).defaultPrevented).toBe(false);
    });
});
