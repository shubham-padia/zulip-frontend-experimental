// Helpers for tests of the preferences and notifications forms: find
// a control by its label, change it as a user would, and record the
// requests the form sends.

import {flush} from "solid-js";
import {vi} from "vitest";

import type {FetchRoute} from "../fixtures/fetch.ts";
import {json_response, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";

export type SentRequest = {method: string; path: string; params: Record<string, string>};

export async function settle(): Promise<void> {
    for (let round = 0; round < 3; round += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

// Stubs the API routes the forms call. Each answers with success,
// unless `fail` names it.
export function stub_settings_routes(fail: string[] = []): SentRequest[] {
    const sent: SentRequest[] = [];
    const route =
        (path: string): FetchRoute =>
        (init) => {
            const body = init.body;
            sent.push({
                method: init.method ?? "GET",
                path,
                params: body instanceof URLSearchParams ? Object.fromEntries(body) : {},
            });
            return fail.includes(path)
                ? json_response(400, {result: "error", code: "BAD_REQUEST", msg: "Bad request"})
                : success_response({});
        };
    stub_fetch_routes(
        Object.fromEntries(
            [
                "/settings",
                "/realm/user_settings_defaults",
                "/users/me/subscriptions/properties",
            ].map((path) => [`/api/v1${path}`, route(path)]),
        ),
    );
    return sent;
}

// jsdom has no modal dialogs.
export function stub_dialogs(): void {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
}

export function subsection(container: HTMLElement, title: string): HTMLElement {
    const found = [...container.querySelectorAll<HTMLElement>(".settings-subsection")].find(
        (section) => section.querySelector(".settings-subsection-title")?.textContent === title,
    );
    if (found === undefined) {
        throw new Error(`No subsection ${title}`);
    }
    return found;
}

export function checkbox(container: HTMLElement, label: string): HTMLInputElement {
    const found = [...container.querySelectorAll(".settings-checkbox")].find(
        (element) => element.querySelector(".settings-checkbox-label")?.textContent === label,
    );
    const input = found?.querySelector(".settings-checkbox-input");
    if (!(input instanceof HTMLInputElement)) {
        throw new TypeError(`No checkbox ${label}`);
    }
    return input;
}

export function field(container: HTMLElement, label: string): HTMLElement {
    const found = [...container.querySelectorAll<HTMLElement>(".settings-field")].find(
        (element) => element.querySelector(".settings-field-label")?.textContent === label,
    );
    if (found === undefined) {
        throw new Error(`No field ${label}`);
    }
    return found;
}

export function select(container: HTMLElement, label: string): HTMLSelectElement {
    const input = field(container, label).querySelector("select");
    if (input === null) {
        throw new Error(`No select ${label}`);
    }
    return input;
}

export function click_checkbox(input: HTMLInputElement): void {
    input.checked = !input.checked;
    input.dispatchEvent(new Event("change", {bubbles: true}));
}

export function choose(input: HTMLSelectElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event("change", {bubbles: true}));
}

export function button(container: HTMLElement, label: string): HTMLButtonElement {
    const found = [...container.querySelectorAll("button")].find(
        (element) =>
            element.getAttribute("aria-label") === label || element.textContent.trim() === label,
    );
    if (found === undefined) {
        throw new Error(`No button ${label}`);
    }
    return found;
}

export function status_text(section: HTMLElement): string {
    return [...section.querySelectorAll(".settings-save-status")]
        .map((element) => element.textContent)
        .join("");
}
