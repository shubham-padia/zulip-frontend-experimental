// Helpers for tests of the organization sections: the dev server's
// register data as app state, for a user of a given role, and the
// requests a fetch stub saw.

import {flush} from "solid-js";
import type {vi} from "vitest";

import {parse_register_response} from "../../src/api/register.ts";
import {build_initial_state} from "../../src/state/initial_state.ts";
import type {AppState} from "../../src/state/types.ts";

import register_payload from "./dev_server/register.json";

// Users of the dev server, by role.
export const DESDEMONA = 9;
export const IAGO = 11;
export const HAMLET = 10;
export const POLONIUS = 13;

export function dev_state(user_id: number, fields: Record<string, unknown> = {}): AppState {
    const state = build_initial_state(parse_register_response(register_payload));
    Object.assign(state.settings_data, fields);
    return {...state, current_user_id: user_id};
}

export async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

// The parameters of a request the fetch stub answered.
export function request_params(
    fetch_mock: ReturnType<typeof vi.fn<typeof fetch>>,
    call = 0,
): Record<string, string> {
    const init = fetch_mock.mock.calls[call]?.[1];
    const body = init?.body;
    return Object.fromEntries(body instanceof URLSearchParams ? body : new URLSearchParams());
}

export function subsection(container: HTMLElement, title: string): HTMLElement {
    const section = [...container.querySelectorAll<HTMLElement>(".settings-subsection")].find(
        (element) => element.querySelector(".settings-subsection-title")?.textContent === title,
    );
    if (section === undefined) {
        throw new Error(`No subsection ${title}`);
    }
    return section;
}

export function button(container: HTMLElement, label: string): HTMLButtonElement {
    const found = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
        (element) => element.textContent === label,
    );
    if (found === undefined) {
        throw new Error(`No button ${label}`);
    }
    return found;
}

export function has_button(container: HTMLElement, label: string): boolean {
    return [...container.querySelectorAll("button")].some(
        (element) => element.textContent === label,
    );
}

export function change_select(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

export function type_into(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

export function toggle(input: HTMLInputElement): void {
    input.click();
    flush();
}

export function checkbox(container: HTMLElement, label: string): HTMLInputElement {
    const found = [...container.querySelectorAll<HTMLElement>(".settings-checkbox")].find(
        (element) => element.querySelector("label")?.textContent?.startsWith(label) === true,
    );
    const input = found?.querySelector<HTMLInputElement>("input");
    if (input === undefined || input === null) {
        throw new Error(`No checkbox ${label}`);
    }
    return input;
}
