import {createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {SettingsOverlay} from "../../src/settings/settings_overlay.tsx";
import type {SettingsRoute} from "../../src/settings/settings_sections.ts";
import {settings_sections} from "../../src/settings/settings_sections.ts";
import {stub_media_queries} from "../fixtures/media_query.ts";
import {
    IAGO,
    button,
    dev_state,
    has_button,
    subsection,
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

function open(): {app: RenderedApp; go_to: (key: string) => void} {
    stub_media_queries(1440);
    const [current, set_current] = createSignal(route("organization-profile"));
    rendered = render_with_app(
        () => (
            <SettingsOverlay
                route={current()}
                section_hash={(section) => `#organization/${section.key}`}
                tab_hash={(tab) => `#${tab}`}
                on_close={() => undefined}
            />
        ),
        {state: dev_state(IAGO)},
    );
    return {
        app: rendered,
        go_to(key) {
            set_current(route(key));
            flush();
        },
    };
}

function name_input(container: HTMLElement): HTMLInputElement {
    return container.querySelector<HTMLInputElement>("#id_realm_name")!;
}

describe("unsaved changes", () => {
    it("stay when the user goes to another section and back", () => {
        const {app, go_to} = open();
        type_into(name_input(app.container), "Zulip Test");
        go_to("organization-settings");
        expect(has_button(app.container, "Save changes")).toBe(false);
        go_to("organization-profile");
        expect(name_input(app.container).value).toBe("Zulip Test");
        button(subsection(app.container, "Organization profile"), "Discard").click();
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
});
