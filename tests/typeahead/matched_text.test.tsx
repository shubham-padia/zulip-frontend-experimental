import {createSignal, flush} from "solid-js";
import {expect, it} from "vitest";

import {MatchedQuery, MatchedText} from "../../src/typeahead/matched_text.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

it("marks the letters that match what was typed, live", () => {
    const [query, set_query] = createSignal("");
    const {container, dispose} = render_with_app(() => (
        <MatchedQuery value={query}>
            <MatchedText text="Mobile design" />
        </MatchedQuery>
    ));
    const matched = (): string | undefined => container.querySelector(".matched-text")?.textContent;
    const type = (typed: string): void => {
        set_query(typed);
        flush();
        expect(container.textContent).toBe("Mobile design");
    };
    expect(matched()).toBeUndefined();
    type(" DES ");
    expect(matched()).toBe("des");
    type("mob");
    expect(matched()).toBe("Mob");
    type("desk");
    expect(matched()).toBeUndefined();
    dispose();
});
