import {Show, createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {SettingsOverlay} from "../../src/settings/settings_overlay.tsx";
import type {SettingsRoute} from "../../src/settings/settings_sections.ts";
import {settings_sections} from "../../src/settings/settings_sections.ts";
import {stub_media_queries} from "../fixtures/media_query.ts";
import {
    IAGO,
    button,
    checkbox,
    dev_state,
    has_button,
    subsection,
    toggle,
    type_into,
} from "../fixtures/realm_sections.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function route(key: string): SettingsRoute {
    const section = settings_sections.find(
        (item) => item.tab === "organization" && item.key === key,
    )!;
    return {tab: "organization", section, section_given: true, section_tab: undefined};
}

function open(): {
    app: RenderedApp;
    go_to: (key: string) => void;
    set_open: (open: boolean) => void;
} {
    stub_media_queries(1440);
    const [current, set_current] = createSignal(route("organization-profile"));
    const [is_open, set_is_open] = createSignal(true);
    rendered = render_with_app(
        () => (
            <Show when={is_open()}>
                <SettingsOverlay
                    route={current()}
                    section_hash={(section) => `#organization/${section.key}`}
                    tab_hash={(tab) => `#${tab}`}
                    shows_minor_sections={false}
                    on_show_minor_sections={() => undefined}
                    on_close={() => undefined}
                />
            </Show>
        ),
        {state: dev_state(IAGO)},
    );
    return {
        app: rendered,
        go_to(key) {
            set_current(route(key));
            flush();
        },
        set_open(now_open) {
            set_is_open(now_open);
            flush();
        },
    };
}

function name_input(container: HTMLElement): HTMLInputElement {
    return container.querySelector<HTMLInputElement>("#id_realm_name")!;
}

describe("section titles", () => {
    it("leave out what repeats the page's title", () => {
        const {app, go_to} = open();
        const titles = (): string[] =>
            [
                ...app.container.querySelectorAll(
                    ":scope :is(.settings-subsection-title, .settings-list-title)",
                ),
            ].map((title) => title.textContent);
        const page_title = (): string =>
            app.container.querySelector(".settings-header-title")!.textContent;
        expect(page_title()).toBe("Organization profile");
        expect(titles()).toContain("Organization logo");
        expect(titles()).not.toContain("Organization profile");
        // Its help link is beside the page's title.
        expect(app.container.querySelector(":scope .settings-header .help-link")).not.toBeNull();
        go_to("emoji-settings");
        expect(page_title()).toBe("Custom emoji");
        expect(titles()).toEqual([]);
        expect(app.container.querySelector(":scope .settings-header .help-link")).toBeNull();
    });

    it("give an empty table their page's icon, without column headers", () => {
        const {app, go_to} = open();
        go_to("linkifier-settings");
        type_into(app.container.querySelector(":scope .settings-filter-input")!, "zzzz");
        expect(app.container.querySelector("table")).toBeNull();
        expect(app.container.querySelector(".settings-empty-state")!.textContent).toBe(
            "No linkifiers match your current filter.",
        );
        expect(
            app.container.querySelector(":scope .settings-table-empty .empty-state-icon-tile svg"),
        ).not.toBeNull();
    });
});

describe("unsaved changes", () => {
    it("stay when the user goes to another section and back", () => {
        const {app, go_to} = open();
        type_into(name_input(app.container), "Zulip Test");
        go_to("organization-settings");
        expect(has_button(app.container, "Save changes")).toBe(false);
        go_to("organization-profile");
        expect(name_input(app.container).value).toBe("Zulip Test");
        button(app.container, "Discard").click();
        flush();
        expect(name_input(app.container).value).toBe("Zulip Dev");
    });

    it("go when the setting changes while another section shows", () => {
        const {app, go_to} = open();
        type_into(name_input(app.container), "Zulip Test");
        go_to("organization-settings");
        app.update((state) => {
            state.settings_data["realm_name"] = "Renamed";
        });
        go_to("organization-profile");
        expect(name_input(app.container).value).toBe("Renamed");
        expect(has_button(app.container, "Save changes")).toBe(false);
    });

    it("go when the settings close, except for a welcome message", () => {
        const {app, go_to, set_open} = open();
        type_into(name_input(app.container), "Zulip Test");
        go_to("organization-settings");
        const onboarding = (): HTMLElement => subsection(app.container, "Onboarding");
        const welcome_text = (): HTMLTextAreaElement | null =>
            onboarding().querySelector("#id_realm_welcome_message_custom_text");
        toggle(checkbox(onboarding(), "Send a custom Welcome Bot message"));
        expect(document.activeElement).toBe(welcome_text());
        type_into(welcome_text()!, "Welcome!");

        set_open(false);
        set_open(true);
        expect(welcome_text()!.value).toBe("Welcome!");
        button(onboarding(), "Discard").click();
        flush();
        expect(welcome_text()).toBeNull();
        go_to("organization-profile");
        expect(name_input(app.container).value).toBe("Zulip Dev");

        set_open(false);
        set_open(true);
        go_to("organization-settings");
        expect(welcome_text()).toBeNull();
    });
});
