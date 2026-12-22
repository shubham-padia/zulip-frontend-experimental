import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {IntegrationUrlDialog} from "../../src/settings/integration_url_dialog.tsx";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_channel} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;
let write_text: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;

beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
    write_text = vi.fn<(text: string) => Promise<void>>(async () => {
        await Promise.resolve();
    });
    vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    document.body.replaceChildren();
    vi.unstubAllGlobals();
});

function state(): AppState {
    const app_state = make_app_state();
    app_state.realm.realm_url = "https://chat.example.com";
    app_state.channels = {
        9: make_channel({stream_id: 9, name: "Denmark", topics_policy: "inherit"}),
        10: make_channel({stream_id: 10, name: "CI", topics_policy: "disable_empty_topic"}),
    };
    app_state.incoming_webhook_integrations = [
        {
            name: "github",
            display_name: "GitHub",
            all_event_types: ["push", "issues"],
            url_options: [
                {key: "branches", label: "Branches", input_type: "text"},
                {key: "include_bots", label: "Include bots", input_type: "checkbox_enabled"},
            ],
        },
        {name: "sentry", display_name: "Sentry", all_event_types: null, url_options: []},
        {
            name: "slack",
            display_name: "Slack",
            all_event_types: null,
            url_options: [{key: "mapping", label: "", input_type: "text"}],
        },
    ];
    return app_state;
}

function mount(): {closed: () => number} {
    let close_count = 0;
    rendered = render_with_app(
        () => (
            <IntegrationUrlDialog
                api_key="KEY"
                on_close={() => {
                    close_count += 1;
                }}
            />
        ),
        {state: state()},
    );
    return {closed: () => close_count};
}

function selects(): HTMLSelectElement[] {
    return [...document.querySelectorAll<HTMLSelectElement>(".integration-url-dialog select")];
}

function choose(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

function check(label: string, checked: boolean): void {
    const input = [...document.querySelectorAll<HTMLLabelElement>(".integration-url-checkbox")]
        .find((element) => element.textContent.includes(label))
        ?.querySelector("input");
    if (input === undefined || input === null) {
        throw new Error(`No checkbox ${label}`);
    }
    input.checked = checked;
    input.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

function url(): string {
    return document.querySelector(".integration-url-result")?.textContent ?? "";
}

function copy_button(): HTMLButtonElement {
    return document.querySelector<HTMLButtonElement>(".integration-url-dialog .dialog-submit")!;
}

function topic_input(): HTMLInputElement | null {
    return document.querySelector<HTMLInputElement>(".integration-url-content input[type=text]");
}

describe("IntegrationUrlDialog", () => {
    it("builds the URL as the user chooses, and copies it", async () => {
        mount();
        expect(document.activeElement).toBe(selects()[0]);
        expect([...selects()[0]!.options].map((option) => option.textContent)).toEqual([
            "Select an integration",
            "GitHub",
            "Sentry",
            "Slack",
        ]);
        expect(url()).toBe("Integration URL will appear here.");
        expect(copy_button().disabled).toBe(true);
        expect(selects()[1]!.disabled).toBe(true);

        choose(selects()[0]!, "github");
        expect(url()).toBe(
            "https://chat.example.com/api/v1/external/github?api_key=KEY&include_bots=false",
        );
        expect(copy_button().disabled).toBe(false);
        // Before a channel is chosen, a direct message has no topic.
        const single = document.querySelector<HTMLInputElement>(".integration-url-checkbox input")!;
        expect(single.disabled).toBe(true);

        choose(selects()[1]!, "9");
        check("Send all notifications to a single topic", true);
        const topic = topic_input()!;
        expect(topic.placeholder).toBe("general chat");
        topic.value = "CI builds";
        topic.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        check("Include bots", true);
        check("Send notifications for all branches", false);
        expect(document.querySelector(".integration-url-pill-name")?.textContent).toBe("main");
        expect(new URL(url()).searchParams.get("stream")).toBe("9");
        expect(new URL(url()).searchParams.get("topic")).toBe("CI builds");
        expect(new URL(url()).searchParams.get("include_bots")).toBe("true");
        expect(new URL(url()).searchParams.get("branches")).toBe("main");

        copy_button().click();
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
        expect(write_text).toHaveBeenCalledWith(url());
        expect(copy_button().textContent).toBe("Copied!");
    });

    it("filters events, and needs one to copy", () => {
        mount();
        choose(selects()[0]!, "github");
        check("Filter events that will trigger notifications?", true);
        expect(new URL(url()).searchParams.get("only_events")).toBe('["push","issues"]');
        const event_names = [...document.querySelectorAll(".integration-url-event")].map(
            (label) => label.textContent,
        );
        expect(event_names).toEqual(["issues", "push"]);
        [
            ...document.querySelectorAll<HTMLButtonElement>(
                ".integration-url-event-buttons button",
            ),
        ][1]!.click();
        flush();
        expect(copy_button().disabled).toBe(true);
        check("push", true);
        expect(new URL(url()).searchParams.get("only_events")).toBe('["push"]');
        expect(copy_button().disabled).toBe(false);

        // Integrations without event types offer no filter.
        choose(selects()[0]!, "sentry");
        expect(document.body.textContent).not.toContain("Filter events");
    });

    it("needs a topic where the channel does not allow the empty one", () => {
        mount();
        choose(selects()[0]!, "sentry");
        choose(selects()[1]!, "10");
        check("Send all notifications to a single topic", true);
        expect(topic_input()!.placeholder).toBe("");
        expect(copy_button().disabled).toBe(true);
        topic_input()!.value = "alerts";
        topic_input()!.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(copy_button().disabled).toBe(false);
    });

    it("offers Slack's topics and the matching channel", () => {
        mount();
        choose(selects()[0]!, "slack");
        expect([...selects()[1]!.options].map((option) => option.textContent)).toEqual([
            "Direct message to me",
            "Matching Zulip channel",
            "#CI",
            "#Denmark",
        ]);
        choose(selects()[1]!, "matching_channel");
        expect(new URL(url()).searchParams.get("mapping")).toBe("channels");
        // The matching channel is unknown, so the topic is needed.
        expect(copy_button().disabled).toBe(true);

        choose(selects()[1]!, "9");
        choose(selects()[2]!, "map_topics_to_slack_channels");
        expect(new URL(url()).searchParams.get("channels_map_to_topics")).toBe("1");
        expect(topic_input()).toBeNull();
    });

    it("closes on Close and on Esc", () => {
        const {closed} = mount();
        document
            .querySelector<HTMLButtonElement>(".integration-url-dialog .dialog-cancel")!
            .click();
        document.querySelector("dialog")!.dispatchEvent(new Event("cancel", {cancelable: true}));
        expect(closed()).toBe(2);
    });
});
