// Helpers for the tests of the personal settings lists.

import {flush} from "solid-js";
import {vi} from "vitest";

// jsdom has no modal dialogs.
export function stub_dialogs(): void {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
}

export async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

export function type_into(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

export function select_value(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

export function cell_texts(container: HTMLElement, column: number): string[] {
    return [...container.querySelectorAll(`:scope tbody tr td:nth-child(${column})`)].map(
        (cell) => cell.textContent,
    );
}

export function request_body(init: RequestInit): Record<string, string> {
    return init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : {};
}

export function click(element: HTMLElement): void {
    element.click();
    flush();
}

export function request_url(input: RequestInfo | URL): URL {
    return new URL(input instanceof Request ? input.url : input.toString(), "http://localhost");
}

// Records the links that code clicks, such as to open or download a
// file, without following them.
export function capture_link_clicks(): HTMLAnchorElement[] {
    const links: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
        this: HTMLAnchorElement,
    ) {
        links.push(this);
    });
    return links;
}
