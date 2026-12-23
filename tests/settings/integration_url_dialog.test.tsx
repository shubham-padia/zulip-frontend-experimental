import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {IntegrationUrlDialog} from "../../src/settings/integration_url_dialog.tsx";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {
    choose_dropdown_option,
    close_dropdown,
    dropdown_option_names,
    open_dropdown,
} from "../fixtures/settings_dropdown.ts";

let rendered: RenderedApp | undefined;
let write_text: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;

beforeEach(() => {
    stub_popover_api();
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

function mount(app_state = state()): {closed: () => number} {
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
        {state: app_state},
    );
    return {closed: () => close_count};
}

function dropdown_button(index: number): HTMLButtonElement {
    return document.querySelectorAll<HTMLButtonElement>(
        ".integration-url-dialog .settings-dropdown-button",
    )[index]!;
}

function option_names(index: number): string[] {
    const button = dropdown_button(index);
    open_dropdown(button);
    const names = dropdown_option_names(button);
    close_dropdown(button);
    return names;
}

function choose(index: number, name: string): void {
    choose_dropdown_option(dropdown_button(index), name);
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
    return document.querySelector<HTMLInputElement>(
        ".integration-url-content input[type=text]:not(.settings-dropdown-search)",
    );
}

describe("IntegrationUrlDialog", () => {
    it("builds the URL as the user chooses, and copies it", async () => {
        mount();
        expect(document.activeElement).toBe(dropdown_button(0));
        expect(dropdown_button(0).textContent).toBe("Select an integration");
        expect(option_names(0)).toEqual(["GitHub", "Sentry", "Slack"]);
        expect(url()).toBe("Integration URL will appear here.");
        expect(copy_button().disabled).toBe(true);
        expect(dropdown_button(1).disabled).toBe(true);

        choose(0, "GitHub");
        expect(url()).toBe(
            "https://chat.example.com/api/v1/external/github?api_key=KEY&include_bots=false",
        );
        expect(copy_button().disabled).toBe(false);
        // Before a channel is chosen, a direct message has no topic.
        const single = document.querySelector<HTMLInputElement>(".integration-url-checkbox input")!;
        expect(single.disabled).toBe(true);

        choose(1, "Denmark");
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
        choose(0, "GitHub");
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
        choose(0, "Sentry");
        expect(document.body.textContent).not.toContain("Filter events");
    });

    it("needs a topic where the channel does not allow the empty one", () => {
        mount();
        choose(0, "Sentry");
        choose(1, "CI");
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
        choose(0, "Slack");
        expect(option_names(1)).toEqual([
            "Direct message to me",
            "Matching Zulip channel",
            "CI",
            "Denmark",
        ]);
        choose(1, "Matching Zulip channel");
        expect(new URL(url()).searchParams.get("mapping")).toBe("channels");
        // The matching channel is unknown, so the topic is needed.
        expect(copy_button().disabled).toBe(true);

        choose(1, "Denmark");
        choose(2, "Topics named after Slack channels");
        expect(new URL(url()).searchParams.get("channels_map_to_topics")).toBe("1");
        expect(topic_input()).toBeNull();
    });

    it("offers only channels the user may post in", () => {
        const app_state = state();
        app_state.channels[10]!.can_send_message_group = {
            direct_members: [],
            direct_subgroups: [],
        };
        mount(app_state);
        choose(0, "Sentry");
        expect(option_names(1)).toEqual(["Direct message to me", "Denmark"]);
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
