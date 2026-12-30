import type {JSX} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {ComposeTypeahead} from "../../src/compose/create_compose_typeahead.tsx";
import {
    create_compose_typeahead,
    place_at_caret,
} from "../../src/compose/create_compose_typeahead.tsx";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_custom_profile_field} from "../fixtures/custom_profile_field.ts";
import {
    date_time_picker,
    pick_day,
    picked_day,
    picker_submit,
} from "../fixtures/date_time_picker.ts";
import {server_emoji_data} from "../fixtures/emoji_data.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

beforeEach(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
    stub_popover_api();
    // Nor execCommand, so insertions take the fallback.
    Object.defineProperty(document, "execCommand", {
        value: vi.fn(() => false),
        configurable: true,
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.replaceChildren();
});

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

type Target = {channel_id?: number; topic?: string; dm_user_ids?: number[]};

function make_state(): AppState {
    const base = make_app_state();
    return make_app_state({
        realm: {...base.realm, server_emoji_data_url: `/emoji-${Math.random()}.json`},
        users: {
            ...base.users,
            20: make_user({user_id: 20, full_name: "Hamlet bot", is_bot: true}),
        },
        channels: {
            ...base.channels,
            11: make_channel({
                stream_id: 11,
                name: "design",
                rendered_description: "<p>Pixels</p>",
            }),
        },
        topics: {9: [{topic: "lunch", max_message_id: 3}], 10: []},
    });
}

// A textarea wired to the typeahead as the compose box wires it.
function Harness(props: {
    target: Target;
    on_ready: (typeahead: ComposeTypeahead) => void;
    on_send: () => void;
}): JSX.Element {
    let textarea: HTMLTextAreaElement | undefined;
    const [content, set_content] = createSignal("");
    const typeahead = create_compose_typeahead({
        get_textarea: () => textarea,
        set_content,
        get_context: () => props.target,
    });
    props.on_ready(typeahead);
    return (
        <div style={{position: "relative"}}>
            {typeahead.view()}
            <textarea
                ref={(element) => {
                    textarea = element;
                }}
                data-content={content()}
                onInput={() => {
                    typeahead.on_input();
                }}
                onKeyDown={(event) => {
                    if (typeahead.on_keydown(event)) {
                        return;
                    }
                    if (event.key === "Enter") {
                        props.on_send();
                    }
                }}
                onBlur={() => {
                    typeahead.on_blur();
                }}
            />
        </div>
    );
}

type Setup = {
    app: RenderedApp;
    textarea: HTMLTextAreaElement;
    sent: () => number;
    typeahead: ComposeTypeahead;
};

async function setup(target?: Target): Promise<Setup> {
    stub_fetch_sequence([[200, server_emoji_data]]);
    let sends = 0;
    let typeahead: ComposeTypeahead | undefined;
    const app = render_with_app(
        () => (
            <Harness
                target={target ?? {channel_id: 9, topic: "lunch"}}
                on_ready={(value) => {
                    typeahead = value;
                }}
                on_send={() => {
                    sends += 1;
                }}
            />
        ),
        {state: make_state()},
    );
    await settle();
    return {
        app,
        textarea: app.container.querySelector("textarea")!,
        sent: () => sends,
        typeahead: typeahead!,
    };
}

function type(textarea: HTMLTextAreaElement, text: string): void {
    textarea.focus();
    textarea.value = text;
    textarea.setSelectionRange(text.length, text.length);
    textarea.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

function press(textarea: HTMLTextAreaElement, key: string, init: KeyboardEventInit = {}): void {
    textarea.dispatchEvent(
        new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init}),
    );
    flush();
}

function options(app: RenderedApp): string[] {
    return [...app.container.querySelectorAll('[role="option"]')].map(
        (option) => option.textContent ?? "",
    );
}

function selected(app: RenderedApp): string | undefined {
    return (
        app.container.querySelector('[role="option"][aria-selected="true"]')?.textContent ??
        undefined
    );
}

describe("create_compose_typeahead", () => {
    it("suggests mentions and inserts the one picked with Enter", async () => {
        const {app, textarea, sent} = await setup();
        type(textarea, "hi @ham");
        expect(options(app)).toEqual(["King Hamlet", "Hamlet bot Bot"]);
        // The channel's subscribers rank people from the next lookup.
        expect(app.actions.calls).toContainEqual(["load_channel_subscribers", 9]);
        expect(textarea.hasAttribute("role")).toBe(false);
        expect(textarea.getAttribute("aria-autocomplete")).toBe("list");
        expect(textarea.getAttribute("aria-activedescendant")).toBe(
            app.container.querySelector('[role="option"]')!.id,
        );
        press(textarea, "ArrowDown");
        expect(selected(app)).toBe("Hamlet bot Bot");
        press(textarea, "ArrowDown");
        expect(selected(app)).toBe("King Hamlet");
        press(textarea, "ArrowUp");
        expect(selected(app)).toBe("Hamlet bot Bot");
        press(textarea, "Enter");
        expect(textarea.value).toBe("hi @**Hamlet bot** ");
        expect(textarea.selectionStart).toBe(textarea.value.length);
        expect(textarea.dataset["content"]).toBe("hi @**Hamlet bot** ");
        expect(options(app)).toEqual([]);
        expect(textarea.hasAttribute("aria-activedescendant")).toBe(false);
        expect(sent()).toBe(0);
        press(textarea, "Enter");
        expect(sent()).toBe(1);
        app.dispose();
    });

    it("finds people by a profile field, but does not show it", async () => {
        const {app, textarea} = await setup();
        app.update((draft) => {
            draft.custom_profile_fields = [
                make_custom_profile_field({id: 3, use_for_user_matching: true}),
            ];
            draft.users[8]!.profile_data = {3: {value: "prince_of_denmark", rendered_value: null}};
        });
        type(textarea, "hi @prince");
        expect(options(app)).toEqual(["King Hamlet"]);
        app.dispose();
    });

    it("shows whom to mention under headings", async () => {
        const {app, textarea} = await setup();
        const groups = (): [string | undefined, (string | null)[]][] =>
            [...app.container.querySelectorAll('[role="group"]')].map((group) => [
                group.querySelector(`#${CSS.escape(group.getAttribute("aria-labelledby")!)}`)
                    ?.textContent,
                [...group.querySelectorAll('[role="option"]')].map((option) => option.textContent),
            ]);
        app.update((draft) => {
            draft.users[8]!.delivery_email = "hamlet@zulip.com";
            draft.user_groups[1] = make_user_group({
                id: 1,
                name: "hamlets",
                description: "Characters",
                members: [8, draft.current_user_id],
                can_mention_group: 1,
            });
        });
        type(textarea, "@ham");
        expect(groups()).toEqual([
            ["People", ["King Hamlet"]],
            ["Groups", ["hamlets2 members"]],
            ["Bots", ["Hamlet bot Bot"]],
        ]);

        app.update((draft) => {
            draft.channel_subscribers[9] = {status: "loaded", subscribed: {8: true}};
        });
        type(textarea, "@haml");
        expect(groups()[0]).toEqual(["In #Denmark", ["King Hamlet"]]);
        app.update((draft) => {
            draft.channel_subscribers[9] = {status: "loaded", subscribed: {}};
        });
        type(textarea, "@ham");
        expect(groups()[0]).toEqual(["Not in #Denmark", ["King Hamlet"]]);

        type(textarea, "@aml");
        expect(groups()).toEqual([]);
        expect(options(app)).toContain("King Hamlet");

        app.update((draft) => {
            draft.users[60] = make_user({user_id: 60, full_name: "Hamlet"});
            draft.users[61] = make_user({user_id: 61, full_name: "Graham"});
            draft.channel_subscribers[9] = {status: "loaded", subscribed: {8: true}};
            draft.messages[70] = make_channel_message({
                id: 70,
                stream_id: 9,
                topic: "lunch",
                sender_id: 8,
            });
        });
        press(textarea, "Escape");
        type(textarea, "@hamlet");
        expect(groups().slice(0, 2)).toEqual([
            ["Exact match", ["Hamlet"]],
            ["In this topic", ["King Hamlet"]],
        ]);
        type(textarea, "@ham");
        expect(groups().at(-1)).toEqual(["Other matches", ["Graham"]]);
        app.dispose();
    });

    it("shows wildcards and the silent mention hint", async () => {
        const {app, textarea} = await setup();
        type(textarea, "@_al");
        expect(options(app)).toEqual([]);
        type(textarea, "@_ham");
        expect(options(app)).toEqual(["King Hamlet", "Hamlet bot Bot"]);
        expect(app.container.querySelector(".typeahead-footer")!.textContent).toBe(
            "This silent mention won't trigger notifications.",
        );
        type(textarea, "@topi");
        expect(options(app)).toEqual(["topicNotify participants in this conversation"]);
        app.dispose();
    });

    it("opens the time picker and inserts the time picked", async () => {
        const {app, textarea} = await setup();
        type(textarea, "at <time:2026-12-22T10:00:00Z");
        expect(options(app)).toEqual(["Mention a time-zone-aware time"]);
        press(textarea, "Enter");
        expect(options(app)).toEqual([]);
        expect(textarea.value).toBe("at <time:2026-12-22T10:00:00Z");
        expect(picked_day()).toBe("2026-12-22");
        pick_day("2026-12-24");
        picker_submit().click();
        await settle();
        expect(date_time_picker()).toBeNull();
        expect(textarea.value).toMatch(/^at <time:2026-12-24T\d\d:\d\d:00[^>]*> $/);
        expect(textarea.dataset["content"]).toBe(textarea.value);
        expect(textarea.selectionStart).toBe(textarea.value.length);
        app.dispose();
    });

    it("offers direct message wildcards and silences the recipient", async () => {
        const {app, textarea} = await setup({dm_user_ids: [8]});
        type(textarea, "@al");
        expect(options(app)).toEqual(["allNotify recipients"]);
        type(textarea, "@King");
        press(textarea, "Tab");
        expect(textarea.value).toBe("@_**King Hamlet** ");
        app.dispose();
    });

    it("closes on Escape and blur", async () => {
        const {app, textarea} = await setup();
        type(textarea, "@ham");
        press(textarea, "Escape");
        expect(options(app)).toEqual([]);
        press(textarea, "Escape");
        type(textarea, "@ham");
        textarea.dispatchEvent(new FocusEvent("blur"));
        flush();
        expect(options(app)).toEqual([]);
        app.dispose();
    });

    it("picks with Enter and Tab whatever modifier is held", async () => {
        const {app, textarea, sent} = await setup();
        for (const init of [{shiftKey: true}, {ctrlKey: true}, {metaKey: true}]) {
            type(textarea, "@ham");
            press(textarea, "Enter", init);
            expect(textarea.value).toBe("@**King Hamlet** ");
        }
        type(textarea, "@ham");
        press(textarea, "Tab", {shiftKey: true});
        expect(textarea.value).toBe("@**King Hamlet** ");
        expect(sent()).toBe(0);
        // Not while an input method composes the text.
        type(textarea, "@ham");
        press(textarea, "Enter", {isComposing: true});
        expect(textarea.value).toBe("@ham");
        app.dispose();
    });

    it("picks with the mouse once it moves", async () => {
        const {app, textarea} = await setup();
        type(textarea, "@ham");
        const [, second] = app.container.querySelectorAll<HTMLElement>('[role="option"]');
        second!.dispatchEvent(new MouseEvent("mouseenter"));
        flush();
        expect(selected(app)).toBe("King Hamlet");
        second!.dispatchEvent(new MouseEvent("mousemove", {bubbles: true}));
        flush();
        expect(selected(app)).toBe("Hamlet bot Bot");
        const [first] = app.container.querySelectorAll<HTMLElement>('[role="option"]');
        first!.dispatchEvent(new MouseEvent("mouseenter"));
        flush();
        expect(selected(app)).toBe("King Hamlet");
        const mousedown = new MouseEvent("mousedown", {bubbles: true, cancelable: true});
        first!.dispatchEvent(mousedown);
        expect(mousedown.defaultPrevented).toBe(true);
        first!.click();
        flush();
        expect(textarea.value).toBe("@**King Hamlet** ");
        app.dispose();
    });

    it("suggests emoji, languages and slash commands", async () => {
        const {app, textarea} = await setup();
        type(textarea, "nice :octo");
        expect(options(app)).toEqual(["octopus"]);
        expect(
            app.container
                .querySelector(':scope [role="option"] .typeahead-item-emoji')!
                .getAttribute("src"),
        ).toBe("/static/generated/emoji/images-google-64/1f419.png");
        press(textarea, "Enter");
        expect(textarea.value).toBe("nice :octopus: ");

        type(textarea, "```tex");
        expect(options(app)).toContain("text(no highlighting)");
        type(textarea, "/po");
        press(textarea, "Enter");
        expect(textarea.value).toBe("/poll Question");
        expect(textarea.value.slice(textarea.selectionStart, textarea.selectionEnd)).toBe(
            "Question",
        );
        app.dispose();
    });

    it("marks the organization's default code block language", async () => {
        const {app, textarea} = await setup();
        app.update((draft) => {
            draft.realm.realm_default_code_block_language = "python";
        });
        type(textarea, "```pyth");
        expect(options(app)[0]).toBe("python(default)");
        app.dispose();
    });

    it("offers languages at a fence the code button added", async () => {
        const {app, textarea, typeahead} = await setup();
        app.update((draft) => {
            draft.realm.realm_default_code_block_language = "python";
        });
        type(textarea, "```\n\n```");
        textarea.setSelectionRange(3, 3);
        typeahead.on_input();
        flush();
        expect(options(app)).toEqual([]);
        typeahead.offer_code_languages();
        flush();
        expect(options(app)[0]).toBe("python(default)");
        press(textarea, "Enter");
        expect(textarea.value.startsWith("```python")).toBe(true);
        app.dispose();
    });

    it("goes from a channel to its topics", async () => {
        const {app, textarea} = await setup();
        type(textarea, "see #des");
        expect(options(app)).toEqual(["designPixels"]);
        press(textarea, "Enter");
        expect(textarea.value).toBe("see #**design**");
        expect(options(app)).toEqual(["design(link to channel)"]);
        expect(app.actions.calls).toContainEqual(["load_channel_topics", 11]);
        press(textarea, "Escape");
        expect(textarea.value).toBe("see #**design** ");

        type(textarea, "see #den");
        press(textarea, ">");
        expect(textarea.value).toBe("see #**Denmark**");
        type(textarea, "see #**Denmark**>");
        expect(textarea.value).toBe("see #**Denmark>");
        expect(options(app)).toEqual(["Denmark(link to channel)", "lunch"]);
        type(textarea, "see #**Denmark>nu");
        expect(options(app)).toEqual(["nuNew"]);
        press(textarea, "Enter");
        expect(textarea.value).toBe("see #**Denmark>nu** ");

        app.update((draft) => {
            draft.topics[9] = [{topic: "", max_message_id: 4}];
        });
        type(textarea, "see #**Denmark>gen");
        expect(options(app)).toEqual(["genNew", "general chat"]);
        expect(app.container.querySelector(".typeahead-empty-topic")!.textContent).toBe(
            "general chat",
        );
        app.dispose();
    });

    it("follows the cursor", async () => {
        const {app, textarea} = await setup();
        vi.useFakeTimers();
        type(textarea, "@ham and more");
        expect(options(app)).toEqual([]);
        textarea.setSelectionRange(4, 4);
        press(textarea, "ArrowLeft");
        vi.runAllTimers();
        flush();
        expect(options(app)).toEqual(["King Hamlet", "Hamlet bot Bot"]);
        app.dispose();
    });

    it("stays at the cursor when the window's size changes", async () => {
        const {app, textarea} = await setup();
        type(textarea, "@ham");
        const menu = document.querySelector<HTMLElement>(".typeahead-menu")!;
        // jsdom does not lay out.
        Object.defineProperty(menu, "offsetParent", {value: document.body});
        const before = menu.style.top;
        textarea.getBoundingClientRect = () => new DOMRect(0, 300, 200, 40);
        window.dispatchEvent(new Event("resize"));
        expect(menu.style.top).not.toBe(before);
        app.dispose();
    });

    it("follows a click that moves the cursor", async () => {
        const {app, textarea} = await setup();
        type(textarea, "@ham and more");
        expect(options(app)).toEqual([]);
        textarea.setSelectionRange(4, 4);
        textarea.click();
        flush();
        expect(options(app)).toEqual(["King Hamlet", "Hamlet bot Bot"]);
        textarea.setSelectionRange(9, 9);
        textarea.click();
        flush();
        expect(options(app)).toEqual([]);
        app.dispose();
    });
});

describe("place_at_caret", () => {
    function rect(left: number, top: number): DOMRect {
        return new DOMRect(left, top, 0, 0);
    }

    // jsdom does not lay out: the cursor is at the field's corner,
    // and the sizes are given.
    function place(field: {left: number; top: number}): CSSStyleDeclaration {
        const container = document.createElement("div");
        container.getBoundingClientRect = () => rect(90, 400);
        const menu = document.createElement("div");
        Object.defineProperties(menu, {
            offsetParent: {value: container},
            offsetHeight: {value: 200},
            offsetWidth: {value: 300},
        });
        const textarea = document.createElement("textarea");
        document.body.append(textarea);
        textarea.getBoundingClientRect = () => rect(field.left, field.top);
        vi.stubGlobal("innerWidth", 1280);
        vi.stubGlobal("innerHeight", 800);
        place_at_caret(menu, textarea);
        expect(menu.style.getPropertyValue("right")).toBe("auto");
        return menu.style;
    }

    it("opens above the cursor, from its left", () => {
        const style = place({left: 100, top: 500});
        expect([style.top, style.left]).toEqual(["-102px", "10px"]);
        expect(style.transformOrigin).toBe("left bottom");
    });

    it("keeps the list within the room there is", () => {
        const style = place({left: 100, top: 500});
        expect(style.getPropertyValue("--typeahead-room")).toBe("490px");
    });

    it("opens under the cursor's line without room above", () => {
        const style = place({left: 100, top: 100});
        expect([style.top, style.left]).toEqual(["-298px", "10px"]);
        expect(style.transformOrigin).toBe("left top");
    });

    it("stays inside the window", () => {
        expect(place({left: 1200, top: 500}).left).toBe("882px");
    });
});
