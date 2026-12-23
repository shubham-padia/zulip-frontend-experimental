import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {AlertWordsSection} from "../../../src/settings/sections/alert_words.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {
    cell_texts,
    click,
    request_body,
    request_url,
    settle,
    stub_dialogs,
    type_into,
} from "../../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

beforeEach(stub_dialogs);

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_section(alert_words: string[]): RenderedApp {
    rendered = render_with_app(() => <AlertWordsSection />, {
        state: make_app_state({settings_data: {alert_words}}),
    });
    return rendered;
}

function button(container: HTMLElement, text: string): HTMLButtonElement {
    return [...container.querySelectorAll("button")].find(
        (candidate) => candidate.textContent === text,
    )!;
}

describe("AlertWordsSection", () => {
    it("lists the words, sorted, and updates from events", () => {
        const {container, update} = render_section(["zulip", "Apple"]);
        expect(cell_texts(container, 1)).toEqual(["Apple", "zulip"]);
        click(button(container, "Word↑"));
        expect(cell_texts(container, 1)).toEqual(["zulip", "Apple"]);
        update((draft) => {
            draft.settings_data["alert_words"] = [];
        });
        expect(container.querySelector(".settings-empty-state")!.textContent).toBe(
            "There are no current alert words.",
        );
    });

    it("adds a word, and rejects a duplicate", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/users/me/alert_words": () => success_response({alert_words: []}),
        });
        const {container} = render_section(["Apple"]);
        click(button(container, "Add alert word"));
        const dialog = container.querySelector("dialog")!;
        const submit = dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
        expect(submit.disabled).toBe(true);
        const input = dialog.querySelector<HTMLInputElement>("#add-alert-word-name")!;

        type_into(input, " apple ");
        click(submit);
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe(
            "Alert word already exists!",
        );
        expect(fetch_mock).not.toHaveBeenCalled();

        type_into(input, " banana ");
        click(submit);
        await settle();
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("POST");
        expect(request_body(fetch_mock.mock.calls[0]![1]!)).toEqual({
            alert_words: '["banana"]',
        });
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("removes a word, and says whether it worked", async () => {
        let fail = false;
        const fetch_mock = stub_fetch_routes({
            "/json/users/me/alert_words": () =>
                fail
                    ? json_response(400, {result: "error", msg: "Bad", code: "BAD_REQUEST"})
                    : success_response({alert_words: []}),
        });
        const {container} = render_section(["Apple"]);
        click(container.querySelector<HTMLButtonElement>("button[aria-label=Delete]")!);
        await settle();
        const url = request_url(fetch_mock.mock.calls[0]![0]);
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("DELETE");
        expect(url.searchParams.get("alert_words")).toBe('["Apple"]');
        expect(container.querySelector(".settings-banner")!.textContent).toBe(
            "Alert word Apple removed successfully!",
        );

        fail = true;
        click(container.querySelector<HTMLButtonElement>("button[aria-label=Delete]")!);
        await settle();
        expect(container.querySelector(".settings-banner")!.textContent).toBe(
            "Error removing alert word Apple!",
        );
    });
});
