import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {
    can_report_messages,
    report_needs_description,
    report_types,
} from "../../src/message_actions/message_report.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {press_esc_in_dialog} from "../fixtures/dialog.ts";
import {json_response, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {
    clean_up_feed_environment,
    control,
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

async function open_report(app: RenderedApp): Promise<HTMLElement> {
    control(app, 1, "menu").click();
    await settle();
    const item = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((element) =>
        element.textContent.includes("Report message"),
    )!;
    item.click();
    await settle();
    return document.querySelector<HTMLElement>(".message-report-dialog")!;
}

function submit_button(dialog: HTMLElement): HTMLButtonElement {
    return dialog.querySelector<HTMLButtonElement>(".dialog-submit")!;
}

function set_value(element: HTMLSelectElement | HTMLTextAreaElement, value: string): void {
    element.value = value;
    element.dispatchEvent(
        new Event(element instanceof HTMLSelectElement ? "change" : "input", {bubbles: true}),
    );
    flush();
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

    it("requires a description for another reason", () => {
        expect(report_needs_description("other", " ")).toBe(true);
        expect(report_needs_description("other", "why")).toBe(false);
        expect(report_needs_description("spam", "")).toBe(false);
    });
});

describe("report message dialog", () => {
    it("is offered only with a moderation request channel", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).not.toContain("Report message");
        app.dispose();
    });

    it("reports the message with a reason and details", async () => {
        const fetch_mock = stub_fetch_routes({[report_url]: () => success_response({})});
        const app = await render_with_moderation();
        const dialog = await open_report(app);
        expect(dialog.textContent).toContain("Report a message");
        expect(dialog.textContent).toContain("King Hamlet");
        // The message stays hidden until asked for.
        expect(dialog.querySelector(".message-report-content")).toBeNull();
        dialog.querySelector<HTMLButtonElement>(".message-report-toggle")!.click();
        flush();
        expect(dialog.querySelector(".message-report-content")!.textContent).toBe("Hi");
        const select = dialog.querySelector("select")!;
        expect(select.value).toBe("spam");
        expect(document.activeElement).toBe(select);
        set_value(select, "harassment");
        set_value(dialog.querySelector("textarea")!, "  Rude  ");
        submit_button(dialog).click();
        await settle();
        expect(fetch_mock.mock.calls[0]![0]).toBe(report_url);
        const body = fetch_mock.mock.calls[0]![1]?.body;
        expect(Object.fromEntries(body instanceof URLSearchParams ? body : [])).toEqual({
            report_type: "harassment",
            description: "Rude",
        });
        expect(document.querySelector(".message-report-dialog")).toBeNull();
        app.dispose();
    });

    it("closes from the close button in its header", async () => {
        const app = await render_with_moderation();
        const dialog = await open_report(app);
        dialog.querySelector<HTMLButtonElement>(".dialog-close")!.click();
        flush();
        expect(document.querySelector(".message-report-dialog")).toBeNull();
        app.dispose();
    });

    it("asks for details for another reason, and shows the server's error", async () => {
        stub_fetch_routes({
            [report_url]: () => json_response(400, {result: "error", msg: "Not configured"}),
        });
        const app = await render_with_moderation();
        const dialog = await open_report(app);
        set_value(dialog.querySelector("select")!, "other");
        expect(submit_button(dialog).disabled).toBe(true);
        expect(submit_button(dialog).dataset["tooltip"]).toBe(
            "Please explain why you are reporting this message.",
        );
        set_value(dialog.querySelector("textarea")!, "Why");
        submit_button(dialog).click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe("Not configured");
        press_esc_in_dialog(dialog);
        expect(document.querySelector(".message-report-dialog")).toBeNull();
        app.dispose();
    });
});
