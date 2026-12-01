import {describe, expect, it} from "vitest";

import {
    RESOLVED_TOPIC_PREFIX,
    display_parts,
    is_resolved,
    resolve_name,
    toggled_resolved_name,
    unresolve_name,
} from "../src/resolved_topic.ts";

describe("resolved topics", () => {
    it("tells resolved topics by the canonical prefix", () => {
        expect(RESOLVED_TOPIC_PREFIX).toBe("✔ ");
        expect(is_resolved("✔ lunch")).toBe(true);
        expect(is_resolved("✔lunch")).toBe(false);
        expect(is_resolved("lunch ✔")).toBe(false);
        expect(is_resolved("")).toBe(false);
    });

    it("resolves and unresolves names", () => {
        expect(resolve_name("lunch")).toBe("✔ lunch");
        expect(unresolve_name("✔ lunch")).toBe("lunch");
        expect(unresolve_name("lunch")).toBe("lunch");
        // As the server, every repeated mark goes.
        expect(unresolve_name("✔ ✔✔ lunch")).toBe("lunch");
        expect(unresolve_name("✔lunch")).toBe("✔lunch");
    });

    it("toggles a name", () => {
        expect(toggled_resolved_name("lunch")).toBe("✔ lunch");
        expect(toggled_resolved_name("✔ lunch")).toBe("lunch");
        expect(toggled_resolved_name("✔ ✔ lunch")).toBe("lunch");
    });

    it("splits names for display without merging topics", () => {
        expect(display_parts("✔ lunch")).toEqual(["✔ ", "lunch"]);
        expect(display_parts("✔ ✔ lunch")).toEqual(["✔ ", "✔ lunch"]);
        expect(display_parts("lunch")).toEqual(["", "lunch"]);
    });
});
