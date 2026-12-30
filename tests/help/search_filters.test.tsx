import {afterEach, describe, expect, it} from "vitest";

import {SearchFiltersHelp} from "../../src/help/search_filters.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function filters(app: RenderedApp): Map<string, string> {
    return new Map(
        [...app.container.querySelectorAll(".help-table-row")].map((row) => {
            const [filter, effect] = row.querySelectorAll("td");
            return [filter!.textContent, effect!.textContent];
        }),
    );
}

describe("SearchFiltersHelp", () => {
    it("lists each filter and what it does", () => {
        const app = render_with_app(() => <SearchFiltersHelp />);
        rendered = app;
        const effects = filters(app);
        expect(effects.get("keyword")).toBe("Search for keyword in the topic or message content.");
        expect(effects.get("channel:channel")).toBe("Narrow to messages on channel channel.");
        expect(effects.get("dm:user A, user B")).toBe(
            "Narrow to direct messages with specified users.",
        );
        expect(effects.get("-is:resolved")).toBe("Narrow to messages in unresolved topics.");
        expect(effects.get("channels:public")).toBe("Search all public channels.");
        expect(effects.get("date:date")).toBe("Narrow to messages around date.");
        expect(effects.size).toBe(29);

        expect(
            [...app.container.querySelectorAll("caption")].map((caption) => caption.textContent),
        ).toEqual(["Words and content", "Place", "People", "State", "Date and single messages"]);

        // The part the user fills in is set apart.
        const value = app.container.querySelector(".search-filters-value");
        expect(value?.textContent).toBe("keyword");

        const link = app.container.querySelector<HTMLAnchorElement>(".info-overlay-docs-link")!;
        expect(link.href).toBe("http://localhost:9991/help/search-for-messages#search-filters");
    });

    it("tells a guest they search only the public channels they can view", () => {
        const state = make_app_state();
        state.users[state.current_user_id]!.is_guest = true;
        const app = render_with_app(() => <SearchFiltersHelp />, {state});
        rendered = app;
        expect(filters(app).get("channels:public")).toBe(
            "Search all public channels that you can view.",
        );
    });
});
