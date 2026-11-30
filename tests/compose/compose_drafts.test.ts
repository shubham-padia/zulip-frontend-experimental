import {flush} from "solid-js";
import {expect, it} from "vitest";

import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {make_app_state} from "../fixtures/app_state.ts";

it("starts every narrow with an empty draft", () => {
    const drafts = compose_drafts(make_app_state());
    expect(drafts.get("channel:9")).toEqual({content: "", topic: undefined});
});

it("keeps content and topic for each narrow", () => {
    const drafts = compose_drafts(make_app_state());
    drafts.set_content("channel:9", "Hello");
    drafts.set_topic("channel:9", "lunch");
    drafts.set_topic("dm:8", "ignored later");
    drafts.set_content("dm:8", "Hi");
    flush();
    expect(drafts.get("channel:9")).toEqual({content: "Hello", topic: "lunch"});
    expect(drafts.get("dm:8")).toEqual({content: "Hi", topic: "ignored later"});
});

it("shares drafts within a session and not across sessions", () => {
    const state = make_app_state();
    compose_drafts(state).set_content("channel:9", "Hello");
    flush();
    expect(compose_drafts(state).get("channel:9").content).toBe("Hello");
    expect(compose_drafts(make_app_state()).get("channel:9").content).toBe("");
});
