// Uses the picker for a day and a time that is on the page.

import {flush} from "solid-js";

export function date_time_picker(): HTMLElement | null {
    return document.querySelector(".date-time-picker");
}

export function picked_day(): string | undefined {
    return document.querySelector<HTMLElement>(".date-time-picker-day[aria-pressed='true']")
        ?.dataset["day"];
}

// Picks a day of the month that shows, such as "2026-12-24".
export function pick_day(day: string): void {
    const button = document.querySelector<HTMLElement>(
        `.date-time-picker-day[data-day="${CSS.escape(day)}"]`,
    )!;
    button.focus();
    button.click();
    flush();
}

export function time_field(): HTMLInputElement {
    return document.querySelector<HTMLInputElement>(".date-time-picker-time-input")!;
}

export function type_time(text: string): void {
    time_field().value = text;
    time_field().dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

export function picker_foot(): string {
    return document.querySelector(".date-time-picker-foot [role=status]")!.textContent;
}

export function picker_submit(): HTMLButtonElement {
    return document.querySelector<HTMLButtonElement>(".date-time-picker-foot button")!;
}
