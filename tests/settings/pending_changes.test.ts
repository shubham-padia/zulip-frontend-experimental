import {createRoot, createSignal, flush} from "solid-js";
import * as z from "zod/mini";
import {describe, expect, it} from "vitest";

import type {PendingChanges} from "../../src/settings/settings_controls.tsx";
import {create_pending_changes} from "../../src/settings/settings_controls.tsx";

type Subsection = {
    pending: PendingChanges;
    name: () => string;
    language: () => string;
    set_server: (values: {name?: string; language?: string}) => void;
    dispose: () => void;
};

// A subsection with two fields, as the server has them.
function subsection(): Subsection {
    return createRoot((dispose) => {
        const [server_name, set_server_name] = createSignal("Zulip");
        const [server_language, set_server_language] = createSignal("en");
        const pending = create_pending_changes();
        return {
            pending,
            name: () => pending.value("name", server_name, z.string()),
            language: () => pending.value("language", server_language, z.string()),
            set_server(values) {
                if (values.name !== undefined) {
                    set_server_name(values.name);
                }
                if (values.language !== undefined) {
                    set_server_language(values.language);
                }
                flush();
            },
            dispose,
        };
    });
}

describe("create_pending_changes", () => {
    it("keeps changes until they are discarded", () => {
        const section = subsection();
        expect(section.name()).toBe("Zulip");
        expect(section.language()).toBe("en");
        section.pending.set("name", "Lear", "Zulip");
        flush();
        expect(section.name()).toBe("Lear");
        expect(section.pending.changes()).toEqual({name: "Lear"});
        section.pending.set("name", "Zulip", "Zulip");
        flush();
        expect(section.pending.has_changes()).toBe(false);
        section.pending.set("name", "Lear", "Zulip");
        section.pending.discard();
        flush();
        expect(section.name()).toBe("Zulip");
        section.dispose();
    });

    it("discards changes when the server's value of any field changes", () => {
        const section = subsection();
        section.name();
        section.language();
        section.pending.set("name", "Lear", "Zulip");
        flush();
        section.set_server({language: "de"});
        expect(section.pending.has_changes()).toBe(false);
        expect(section.name()).toBe("Zulip");
        expect(section.language()).toBe("de");

        // The changes stay discarded if the server goes back.
        section.set_server({language: "en"});
        expect(section.pending.has_changes()).toBe(false);

        // A new change compares with the new server values.
        section.pending.set("name", "Lear", "Zulip");
        flush();
        section.set_server({language: "en"});
        expect(section.name()).toBe("Lear");
        section.set_server({name: "Lear"});
        expect(section.pending.has_changes()).toBe(false);
        expect(section.name()).toBe("Lear");
        section.dispose();
    });
});
