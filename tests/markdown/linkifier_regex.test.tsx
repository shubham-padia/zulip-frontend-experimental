import {expect, it, vi} from "vitest";

import {bounded_linkifier_regex, use_linkifier_engine} from "../../src/markdown/linkifier_regex.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

it("loads re2js once the organization has a linkifier", async () => {
    const app = render_with_app(() => {
        use_linkifier_engine();
        return undefined;
    });
    await new Promise((resolve) => {
        setTimeout(resolve, 50);
    });
    expect(bounded_linkifier_regex("#[0-9]+")).toBeUndefined();

    app.update((draft) => {
        draft.realm_linkifiers = [{id: 1, pattern: "#[0-9]+", url_template: "https://example.com"}];
    });
    await vi.waitFor(() => {
        expect(bounded_linkifier_regex("#[0-9]+")).toBeDefined();
    });
});
