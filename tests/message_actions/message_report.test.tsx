import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {can_report_messages, report_types} from "../../src/message_actions/message_report.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {json_response, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {
    clean_up_feed_environment,
    control,
    menu,
    menu_labels,
    render_feed,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

const report_url = "/json/messages/1/report";

async function render_with_moderation(): Promise<RenderedApp> {
    const app = await render_feed();
    app.update((draft) => {
        draft.settings_data["realm_moderation_request_channel_id"] = 20;
    });
    return app;
}

// Opens the menu's page to report the message.
async function open_report(app: RenderedApp, message_id = 1): Promise<void> {
    control(app, message_id, "menu").click();
    await settle();
    await choose("Report message");
}

function menu_item(name: string): HTMLElement {
    return menu_items().find((item) => item.textContent.includes(name))!;
}

function menu_items(): HTMLElement[] {
    return [...menu()!.querySelectorAll<HTMLElement>("[role^=menuitem]")];
}

async function choose(name: string, detail = 1): Promise<void> {
    menu_item(name).dispatchEvent(new MouseEvent("click", {bubbles: true, detail}));
    await settle();
}

function chosen_reasons(): (string | null)[] {
    return [...menu()!.querySelectorAll("[role=menuitemradio][aria-checked=true]")].map((item) =>
        item.getAttribute("data-report-type"),
    );
}

function press_outside(): void {
    document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
}

const back_button = (): HTMLButtonElement => menu()!.querySelector(".report-menu-back")!;
const status = (): string => menu()!.querySelector("[role=status]")!.textContent;
const details = (): HTMLTextAreaElement | null => menu()!.querySelector("textarea");
const submit_button = (): HTMLButtonElement => menu()!.querySelector(".report-menu-submit")!;

function write_details(text: string): void {
    details()!.value = text;
    details()!.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

// The message's toolbar also asks for the server's emoji.
function sent_reports(fetch_mock: ReturnType<typeof stub_fetch_routes>): unknown[] {
    return fetch_mock.mock.calls
        .filter(([url]) => url === report_url)
        .map(([, init]) =>
            Object.fromEntries(init?.body instanceof URLSearchParams ? init.body : []),
        );
}

describe("can_report_messages", () => {
    it("needs a moderation request channel and feature level 382", () => {
        const state = make_app_state();
        expect(can_report_messages(state)).toBe(false);
        state.settings_data["realm_moderation_request_channel_id"] = -1;
        expect(can_report_messages(state)).toBe(false);
        state.settings_data["realm_moderation_request_channel_id"] = null;
        expect(can_report_messages(state)).toBe(false);
        state.settings_data["realm_moderation_request_channel_id"] = 20;
        expect(can_report_messages(state)).toBe(true);
        state.realm.zulip_feature_level = 381;
        expect(can_report_messages(state)).toBe(false);
    });
});

describe("report_types", () => {
    it("uses the server's types, or the original ones", () => {
        const state = make_app_state();
        expect(report_types(state).map((type) => type.key)).toEqual([
            "spam",
            "harassment",
            "inappropriate",
            "norms",
            "other",
        ]);
        state.settings_data["server_report_message_types"] = [{key: "abuse", name: "Abuse"}];
        expect(report_types(state)).toEqual([{key: "abuse", name: "Abuse"}]);
    });
});

describe("reporting a message from its menu", () => {
    it("is offered only with a moderation request channel", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).not.toContain("Report message");
        app.dispose();
    });

    it("sends a reason that is chosen twice, and says so", async () => {
        const fetch_mock = stub_fetch_routes({[report_url]: () => success_response({})});
        const app = await render_with_moderation();
        await open_report(app);
        expect(chosen_reasons()).toEqual([]);
        await choose("Spam");
        await choose("Harassment");
        expect(chosen_reasons()).toEqual(["harassment"]);
        expect(status()).toBe("Choose “Harassment” again to send the report.");
        expect(sent_reports(fetch_mock)).toEqual([]);
        await choose("Harassment");
        expect(sent_reports(fetch_mock)).toEqual([{report_type: "harassment", description: ""}]);
        expect(status()).toBe("Reported as “Harassment”");
        expect(menu()!.textContent).toContain("The moderators have it. King Hamlet isn’t told.");
        await choose("Close");
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("sends nothing on a double-click or while a key is held down", async () => {
        const fetch_mock = stub_fetch_routes({[report_url]: () => success_response({})});
        const app = await render_with_moderation();
        await open_report(app);
        await choose("Spam", 1);
        await choose("Spam", 2);
        const key = (repeat: boolean): KeyboardEvent =>
            new KeyboardEvent("keydown", {key: "Enter", repeat, bubbles: true, cancelable: true});
        const reason = menu_item("Spam");
        expect(reason.dispatchEvent(key(true))).toBe(false);
        expect(reason.dispatchEvent(key(false))).toBe(true);
        expect(sent_reports(fetch_mock)).toEqual([]);
        expect(chosen_reasons()).toEqual(["spam"]);
        app.dispose();
    });

    it("sends one report however often it is asked to", async () => {
        const answer = Promise.withResolvers<Response>();
        const fetch_mock = stub_fetch_routes({[report_url]: async () => answer.promise});
        const app = await render_with_moderation();
        await open_report(app);
        await choose("Spam");
        await choose("Spam");
        await choose("Spam");
        await choose("Harassment");
        expect(menu_item("Spam").getAttribute("aria-busy")).toBe("true");
        expect(chosen_reasons()).toEqual(["spam"]);
        answer.resolve(success_response({}));
        await settle();
        expect(sent_reports(fetch_mock)).toHaveLength(1);
        app.dispose();
    });

    it("asks for details for another reason", async () => {
        const fetch_mock = stub_fetch_routes({[report_url]: () => success_response({})});
        const app = await render_with_moderation();
        await open_report(app);
        expect(details()).toBeNull();
        await choose("Other reason");
        expect(document.activeElement).toBe(details());
        write_details("  ");
        expect(submit_button().getAttribute("aria-disabled")).toBe("true");
        expect(submit_button().dataset["tooltip"]).toBe(
            "Please explain why you are reporting this message.",
        );
        submit_button().click();
        details()!.blur();
        await choose("Other reason");
        expect(document.activeElement).toBe(details());
        expect(sent_reports(fetch_mock)).toEqual([]);
        write_details("  Rude  ");
        const held_key = new KeyboardEvent("keydown", {
            key: "Enter",
            repeat: true,
            bubbles: true,
            cancelable: true,
        });
        expect(details()!.dispatchEvent(held_key)).toBe(true);
        submit_button().click();
        flush();
        submit_button().click();
        await settle();
        expect(sent_reports(fetch_mock)).toEqual([{report_type: "other", description: "Rude"}]);
        expect(status()).toBe("Reported as “Other reason”");
        app.dispose();
    });

    it("keeps the reason and shows the server's error when it fails", async () => {
        stub_fetch_routes({
            [report_url]: () => json_response(400, {result: "error", msg: "Not configured"}),
        });
        const app = await render_with_moderation();
        await open_report(app);
        await choose("Spam");
        await choose("Spam");
        expect(menu()!.querySelector("[role=alert]")!.textContent).toBe("Not configured");
        expect(chosen_reasons()).toEqual(["spam"]);
        await choose("Harassment");
        expect(menu()!.querySelector("[role=alert]")).toBeNull();
        app.dispose();
    });

    it("tells about a failure after the menu closed", async () => {
        const answer = Promise.withResolvers<Response>();
        stub_fetch_routes({[report_url]: async () => answer.promise});
        const app = await render_with_moderation();
        await open_report(app);
        await choose("Spam");
        await choose("Spam");
        press_outside();
        await settle();
        expect(menu()).toBeNull();
        answer.resolve(json_response(400, {result: "error", msg: "Not configured"}));
        await settle();
        expect(hotkey_feedback(app.state).current()?.text).toBe("Not configured");
        app.dispose();
    });

    it("tells about a report that arrives after the menu closed", async () => {
        const answer = Promise.withResolvers<Response>();
        const fetch_mock = stub_fetch_routes({[report_url]: async () => answer.promise});
        const app = await render_with_moderation();
        await open_report(app);
        await choose("Spam");
        await choose("Spam");
        // Going back would offer to send it again.
        back_button().click();
        await settle();
        expect(chosen_reasons()).toEqual(["spam"]);
        press_outside();
        await settle();
        // Nor does the menu send another when it is opened again.
        await open_report(app);
        await choose("Spam");
        expect(chosen_reasons()).toEqual([]);
        press_outside();
        await settle();
        answer.resolve(success_response({}));
        await settle();
        expect(hotkey_feedback(app.state).current()?.text).toBe("Reported as “Spam”");
        expect(sent_reports(fetch_mock)).toHaveLength(1);
        app.dispose();
    });

    it("keeps unsent details of the message until they are sent", async () => {
        stub_fetch_routes({[report_url]: () => success_response({})});
        const app = await render_with_moderation();
        const reopen = async (message_id: number): Promise<string> => {
            press_outside();
            await settle();
            await open_report(app, message_id);
            await choose("Other reason");
            return details()!.value;
        };
        await open_report(app);
        await choose("Other reason");
        write_details("Rude");
        expect(await reopen(1)).toBe("Rude");
        submit_button().click();
        await settle();
        expect(await reopen(1)).toBe("");
        write_details("Again");
        expect(await reopen(2)).toBe("");
        app.dispose();
    });

    it("does not say that a moderator or a muted user is not told", async () => {
        stub_fetch_routes({[report_url]: () => success_response({})});
        const app = await render_with_moderation();
        await open_report(app);
        await choose("Spam");
        await choose("Spam");
        expect(menu()!.textContent).toContain("King Hamlet isn’t told");
        app.update((draft) => {
            draft.users[8]!.role = 300;
        });
        expect(menu()!.textContent).not.toContain("isn’t told");
        app.update((draft) => {
            draft.users[8]!.role = 400;
            draft.muted_users[8] = 1_764_000_000;
        });
        expect(menu()!.textContent).not.toContain("King Hamlet");
        app.dispose();
    });

    it("goes back to the menu", async () => {
        const app = await render_with_moderation();
        await open_report(app);
        back_button().click();
        await settle();
        expect(menu_labels()).toContain("Report message");
        app.dispose();
    });

    it("mutes the sender after asking", async () => {
        stub_fetch_routes({[report_url]: () => success_response({})});
        const app = await render_with_moderation();
        await open_report(app);
        await choose("Spam");
        await choose("Spam");
        const button = (name: string): HTMLElement =>
            [...menu()!.querySelectorAll("button")].find(
                (element) => element.textContent === name,
            )!;
        expect(document.activeElement).toBe(menu_item("Mute King Hamlet"));
        // The key that sent the report, still held down.
        const held_key = new KeyboardEvent("keydown", {
            key: "Enter",
            repeat: true,
            bubbles: true,
            cancelable: true,
        });
        expect(document.activeElement!.dispatchEvent(held_key)).toBe(false);
        await choose("Mute King Hamlet");
        button("Cancel").click();
        await settle();
        expect(document.activeElement).toBe(menu_item("Mute King Hamlet"));
        expect(status()).toBe("Reported as “Spam”");
        await choose("Mute King Hamlet");
        button("Confirm").click();
        await settle();
        expect(app.actions.calls).toContainEqual(["set_user_muted", 8, true]);
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("offers no muting for the user's own message", async () => {
        stub_fetch_routes({"/json/messages/2/report": () => success_response({})});
        const app = await render_with_moderation();
        await open_report(app, 2);
        await choose("Spam");
        await choose("Spam");
        expect(menu()!.textContent).toContain("The moderators have it.");
        expect(menu()!.textContent).not.toContain("isn’t told");
        expect(menu_items().map((item) => item.textContent)).toEqual(["Close"]);
        app.dispose();
    });
});
