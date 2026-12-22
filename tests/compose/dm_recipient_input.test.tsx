import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {DmRecipientInput} from "../../src/compose/dm_recipient_input.tsx";
import {make_app_state, make_user, make_user_group} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    document.body.replaceChildren();
});

type Setup = {
    app: RenderedApp;
    input: HTMLInputElement;
    user_ids: () => number[];
    enters: () => number;
};

function setup(initial: number[], with_on_enter = true): Setup {
    const base = make_app_state();
    const state = make_app_state({
        users: {
            ...base.users,
            14: make_user({user_id: 14, full_name: "Cordelia"}),
            15: make_user({user_id: 15, full_name: "Polonius", is_active: false}),
        },
        user_groups: {
            1: make_user_group({id: 1, name: "actors", members: [11, 12, 14]}),
            15: make_user_group({
                id: 15,
                name: "role:everyone",
                is_system_group: true,
                members: [8, 11, 12, 14],
            }),
        },
    });
    const [user_ids, set_user_ids] = createSignal(initial);
    let enters = 0;
    const app = render_with_app(
        () => (
            <DmRecipientInput
                user_ids={user_ids()}
                on_change={set_user_ids}
                {...(with_on_enter
                    ? {
                          on_enter() {
                              enters += 1;
                          },
                      }
                    : {})}
            />
        ),
        {state},
    );
    return {
        app,
        input: app.container.querySelector("input")!,
        user_ids() {
            flush();
            return user_ids();
        },
        enters: () => enters,
    };
}

function type(input: HTMLInputElement, text: string): void {
    input.focus();
    input.value = text;
    input.setSelectionRange(text.length, text.length);
    input.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init});
    target.dispatchEvent(event);
    flush();
    return event.defaultPrevented;
}

function options(app: RenderedApp): string[] {
    return [...app.container.querySelectorAll('[role="option"]')].map(
        (option) => option.textContent ?? "",
    );
}

function pills(app: RenderedApp): string[] {
    return [...app.container.querySelectorAll(".dm-pill")].map((pill) => pill.textContent);
}

describe("DmRecipientInput", () => {
    it("adds a person picked from the suggestions", () => {
        const {app, input, user_ids} = setup([]);
        expect(input.getAttribute("placeholder")).toBe("Add users");
        type(input, "cord");
        expect(options(app)).toEqual(["Cordelia"]);
        expect(input.getAttribute("aria-expanded")).toBe("true");
        expect(input.getAttribute("aria-activedescendant")).toBe(
            app.container.querySelector('[role="option"]')!.id,
        );
        press(input, "Enter");
        expect(user_ids()).toEqual([14]);
        expect(input.value).toBe("");
        expect(document.activeElement).toBe(input);
        expect(options(app)).toEqual([]);
        expect(pills(app)).toEqual(["Cordelia"]);
        expect(input.getAttribute("placeholder")).toBe("");
        expect(app.container.querySelector(".dm-pill-image")!.getAttribute("src")).toBe(
            "/avatar/14",
        );
        app.dispose();
    });

    it("lists people with the Add recipient button, as the web app", () => {
        const {app, input, user_ids} = setup([]);
        const button = app.container.querySelector<HTMLButtonElement>(".dm-recipient-add-button")!;
        expect(button.getAttribute("aria-label")).toBe("Add recipient");
        expect(options(app)).toEqual([]);
        button.click();
        flush();
        expect(document.activeElement).toBe(input);
        expect(options(app)).toContain("Cordelia");
        press(input, "Escape");
        expect(options(app)).toEqual([]);
        button.click();
        flush();
        press(input, "Enter");
        expect(user_ids()).toHaveLength(1);
        expect(options(app)).toEqual([]);
        app.dispose();
    });

    it("adds a group's members, and hides the user once someone is chosen", () => {
        const {app, input, user_ids} = setup([]);
        type(input, "iago");
        expect(options(app)).toEqual(["Iago"]);
        type(input, "act");
        expect(options(app)).toEqual(["actors"]);
        app.container.querySelector<HTMLElement>('[role="option"]')!.click();
        expect(user_ids()).toEqual([12, 14]);
        type(input, "iago");
        expect(options(app)).toEqual([]);
        app.dispose();
    });

    it("moves between and removes pills with the keyboard", () => {
        const {app, input, user_ids} = setup([8, 14, 15]);
        expect(pills(app)).toEqual(["King Hamlet", "Cordelia", "Polonius"]);
        expect(app.container.querySelector(".dm-pill-deactivated")!.textContent).toBe("Polonius");
        const pill_elements = (): HTMLElement[] => [
            ...app.container.querySelectorAll<HTMLElement>(".dm-pill"),
        ];
        input.focus();
        expect(press(input, "Backspace")).toBe(true);
        expect(document.activeElement).toBe(pill_elements()[2]);
        press(pill_elements()[2]!, "ArrowLeft");
        expect(document.activeElement).toBe(pill_elements()[1]);
        press(pill_elements()[1]!, "ArrowLeft");
        press(pill_elements()[0]!, "ArrowLeft");
        expect(document.activeElement).toBe(pill_elements()[0]);
        press(pill_elements()[0]!, "ArrowRight");
        expect(document.activeElement).toBe(pill_elements()[1]);
        press(pill_elements()[1]!, "x");
        press(pill_elements()[1]!, "Backspace");
        expect(user_ids()).toEqual([8, 15]);
        expect(document.activeElement).toBe(input);

        press(input, "ArrowLeft");
        press(pill_elements()[1]!, "ArrowRight");
        expect(document.activeElement).toBe(input);
        press(pill_elements()[0]!, "Delete");
        expect(user_ids()).toEqual([15]);

        type(input, "ab");
        input.setSelectionRange(1, 1);
        expect(press(input, "Backspace")).toBe(false);
        app.dispose();
    });

    it("copies the name of the focused pill", () => {
        const {app} = setup([8, 14]);
        const pill = app.container.querySelectorAll<HTMLElement>(".dm-pill")[1]!;
        const copy = (): [string, string] | undefined => {
            let copied: [string, string] | undefined;
            const event = new Event("copy", {bubbles: true, cancelable: true});
            Object.defineProperty(event, "clipboardData", {
                value: {
                    setData(format: string, text: string) {
                        copied = [format, text];
                    },
                },
            });
            pill.dispatchEvent(event);
            return copied;
        };
        expect(copy()).toBeUndefined();
        pill.focus();
        expect(copy()).toEqual(["text/plain", "Cordelia"]);
        app.dispose();
    });

    it("removes a pill with its button", () => {
        const {app, user_ids} = setup([8, 14]);
        const remove = app.container.querySelector<HTMLElement>(".dm-pill-remove")!;
        expect(remove.getAttribute("aria-label")).toBe("Remove King Hamlet");
        remove.click();
        expect(user_ids()).toEqual([14]);
        app.dispose();
    });

    it("marks text that is not a suggestion, and moves on from an empty input", () => {
        const {app, input, enters, user_ids} = setup([]);
        expect(press(input, "Backspace")).toBe(false);
        press(input, "Enter");
        expect(enters()).toBe(1);
        press(input, "Enter", {isComposing: true});
        expect(press(input, ",")).toBe(true);
        expect(enters()).toBe(1);
        type(input, "zzz");
        press(input, "Enter");
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(app.container.querySelector(".dm-recipient-invalid")).not.toBeNull();
        type(input, "zz");
        expect(input.hasAttribute("aria-invalid")).toBe(false);
        press(input, ",");
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(user_ids()).toEqual([]);
        app.dispose();
    });

    it("makes pills of typed user ids and emails, keeping the rest", () => {
        const {app, input, user_ids} = setup([]);
        // Typed text that names someone with no suggestion shown,
        // such as a user id.
        type(input, "14");
        press(input, "Enter");
        expect(user_ids()).toEqual([14]);
        expect(input.value).toBe("");
        type(input, "HAMLET@zulip.com, nobody@zulip.com");
        press(input, ",");
        expect(user_ids()).toEqual([14, 8]);
        expect(input.value).toBe("nobody@zulip.com");
        expect(input.getAttribute("aria-invalid")).toBe("true");
        app.dispose();
    });

    it("makes pills of pasted user ids and emails", () => {
        const {app, input, user_ids} = setup([]);
        input.focus();
        const paste = new Event("paste", {bubbles: true, cancelable: true});
        Object.defineProperty(paste, "clipboardData", {
            value: {getData: () => "hamlet@zulip.com\n12, 8, someone"},
        });
        input.dispatchEvent(paste);
        flush();
        expect(paste.defaultPrevented).toBe(true);
        expect(user_ids()).toEqual([8, 12]);
        // A duplicate and unknown text stay, unflagged.
        expect(input.value).toBe("8, someone");
        expect(input.hasAttribute("aria-invalid")).toBe(false);
        app.dispose();
    });

    it("replaces the user when someone else is added", () => {
        const {app, input, user_ids} = setup([11]);
        type(input, "12");
        press(input, "Enter");
        expect(user_ids()).toEqual([12]);
        app.dispose();
    });

    it("closes the suggestions on Escape and blur", () => {
        const {app, input} = setup([], false);
        type(input, "cord");
        press(input, "ArrowDown");
        expect(press(input, "Escape")).toBe(true);
        expect(options(app)).toEqual([]);
        type(input, "cord");
        input.dispatchEvent(new FocusEvent("blur"));
        flush();
        expect(options(app)).toEqual([]);
        type(input, "");
        press(input, "Enter");
        app.dispose();
    });

    it("focuses the input from the field, and names unknown users", () => {
        const {app, input} = setup([99]);
        expect(pills(app)).toEqual(["Unknown user"]);
        expect(app.container.querySelector(".dm-pill-image")!.getAttribute("src")).toBe(
            "/avatar/99",
        );
        app.container.querySelector<HTMLElement>(".dm-pill")!.click();
        expect(document.activeElement).not.toBe(input);
        app.container.querySelector<HTMLElement>(".dm-recipient-field")!.click();
        expect(document.activeElement).toBe(input);
        app.dispose();
    });

    it("shows its error, shakes, and gives the compose box its input", () => {
        let shakes_ended = 0;
        let ref: HTMLInputElement | undefined;
        const app = render_with_app(() => (
            <DmRecipientInput
                user_ids={[]}
                on_change={() => undefined}
                error_id="hint"
                shaking={true}
                on_shake_end={() => {
                    shakes_ended += 1;
                }}
                ref={(element) => {
                    ref = element;
                }}
            />
        ));
        const input = app.container.querySelector("input")!;
        expect(ref).toBe(input);
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(input.getAttribute("aria-describedby")).toBe("hint");
        const field = app.container.querySelector(".dm-recipient-field")!;
        expect(field.classList.contains("dm-recipient-invalid")).toBe(true);
        expect(field.classList.contains("compose-shake")).toBe(true);
        field.dispatchEvent(new Event("animationend"));
        expect(shakes_ended).toBe(1);
        app.dispose();
    });
});
