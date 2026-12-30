import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {vivid_channel_color} from "../../src/channel_color.ts";
import type {Draft} from "../../src/compose/compose_drafts.ts";
import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import type {ComposeRequest} from "../../src/compose/compose_state.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {DraftsView} from "../../src/drafts/drafts_view.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {create_steps_to_view_before} from "../../src/routing/history_depth.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let app: RenderedApp | undefined;

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(new Date(2025, 10, 30, 15, 0));
});

afterEach(() => {
    app?.dispose();
    app = undefined;
    localStorage.clear();
    window.location.hash = "";
    vi.useRealTimers();
});

const now = new Date(2025, 10, 30, 14, 5).getTime();

function channel_draft(
    channel_id: number | undefined,
    topic: string,
    content: string,
    updated_at = now,
): Draft {
    return {kind: "channel", channel_id, topic, content, updated_at, is_sending_saving: false};
}

function dm_draft(user_ids: number[], content: string, updated_at = now): Draft {
    return {kind: "dm", user_ids, content, updated_at, is_sending_saving: false};
}

// Mounts the view with the given drafts, and returns their ids.
function mount(drafts: Draft[], previous_narrow?: Narrow): {app: RenderedApp; ids: string[]} {
    const rendered = render_with_app(() => <DraftsView previous_narrow={previous_narrow} />);
    app = rendered;
    const store = compose_drafts(rendered.state);
    const ids = drafts.map((draft) => store.add(draft));
    flush();
    return {app: rendered, ids};
}

function card_texts(container: HTMLElement): string[] {
    return [...container.querySelectorAll(":scope .draft-card .recipient-header")].map(
        (header) => header.textContent ?? "",
    );
}

function headings(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".drafts-group-heading")].map(
        (heading) => heading.textContent ?? "",
    );
}

function button(container: HTMLElement, selector: string, index = 0): HTMLButtonElement {
    const element = container.querySelectorAll<HTMLButtonElement>(selector)[index];
    if (element === undefined) {
        throw new Error(`No ${selector}`);
    }
    return element;
}

it("shows an empty state without drafts", () => {
    const {app} = mount([]);
    expect(app.container.querySelector(".centered-page-title")?.textContent).toBe("No drafts.");
    expect(app.container.querySelector(".drafts-list")).toBeNull();
});

it("says so when drafts are not synced", () => {
    const {app} = mount([channel_draft(9, "lunch", "Soup?")]);
    const hint = app.container.querySelector(".card-list-hint")!;
    expect(hint.textContent).toBe("To restore a draft, click on it or press Enter.");
    app.update((draft) => {
        draft.user_settings.enable_drafts_synchronization = false;
    });
    expect(hint.textContent).toBe(
        "To restore a draft, click on it or press Enter. Drafts are not synced to other devices and browsers.",
    );
});

it("opens without focus or keys in its hint on a touch screen", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query.includes("hover: none"),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }));
    const {app} = mount([channel_draft(9, "lunch", "Soup?")]);
    expect(app.container.querySelector(".card-list-hint")!.textContent).toBe(
        "Tap a draft to restore it.",
    );
    expect(document.activeElement).toBe(document.body);
    vi.unstubAllGlobals();
});

it("lists the current conversation's drafts first, with their recipients", () => {
    const {app} = mount(
        [
            channel_draft(9, "lunch", "Soup?", now - 1000),
            dm_draft([12], "Hi Othello", now),
            channel_draft(10, "", "Empty topic"),
            channel_draft(9, "lunch", "Bread?", now - 500),
            dm_draft([], "Nobody"),
            channel_draft(undefined, "x", "Nowhere"),
        ],
        {kind: "topic", channel_id: 9, topic: "lunch"},
    );
    expect(headings(app.container)).toEqual(["Drafts from #Denmark > lunch", "Other drafts"]);
    expect(app.container.querySelector(".card-list-hint")?.textContent).toBe(
        "To restore a draft, click on it or press Enter.",
    );
    const texts = card_texts(app.container);
    expect(texts.slice(0, 2)).toEqual(["DenmarklunchToday", "DenmarklunchToday"]);
    expect(texts).toContain("You and Othello, the Moor of VeniceToday");
    expect(texts).toContain("Veronageneral chatToday");
    expect(texts).toContain("No DM recipientsToday");
    expect(texts).toContain("No channel selectedxToday");
    // The channel name is text in the header, never a pill.
    expect(app.container.querySelector(".recipient-header-channel-label")?.textContent).toBe(
        "Denmark",
    );
});

it("names channels that the user is not subscribed to, or that are archived", () => {
    const {app} = mount([channel_draft(9, "lunch", "Soup?"), channel_draft(10, "", "Bread?")], {
        kind: "channel",
        channel_id: 9,
    });
    app.update((draft) => {
        const {color: _color, ...denmark} = draft.channels[9]!;
        draft.unsubscribed_channels[9] = denmark;
        draft.archived_channels[10] = {...draft.channels[10]!, is_archived: true};
        delete draft.channels[9];
        delete draft.channels[10];
    });
    expect(card_texts(app.container)).toEqual(["DenmarklunchToday", "Veronageneral chatToday"]);
    expect(headings(app.container)).toEqual(["Drafts from #Denmark", "Other drafts"]);
    // Without access, not even the name is known.
    app.update((draft) => {
        delete draft.unsubscribed_channels[9];
    });
    expect(card_texts(app.container)).toContain("No channel selectedlunchToday");
    expect(headings(app.container)).toEqual([]);
});

it("tints a card's header as the message feed's", () => {
    const {app} = mount([channel_draft(9, "lunch", "Soup?")]);
    const color = app.state.channels[9]?.color;
    expect(color).toBeDefined();
    expect(
        app.container
            .querySelector<HTMLElement>(":scope .draft-card .recipient-header")
            ?.style.getPropertyValue("--color-recipient-channel"),
    ).toBe(vivid_channel_color(color));
});

it("names direct message conversations in the heading", () => {
    const {app} = mount([dm_draft([12], "Hi"), dm_draft([11], "Note")], {
        kind: "dm",
        user_ids: [12],
    });
    expect(headings(app.container)).toEqual([
        "Drafts from conversation with Othello, the Moor of Venice",
        "Other drafts",
    ]);
    expect(card_texts(app.container)).toContain("YouToday");
});

it("shows a draft as the user's message, with its time", () => {
    const {app} = mount([channel_draft(9, "lunch", "Soup?")]);
    const {users, current_user_id} = app.state;
    expect(app.container.querySelector(".message-sender-name")?.textContent).toBe(
        users[current_user_id]?.full_name,
    );
    expect(app.container.querySelector(":scope .draft-card .message-avatar")).not.toBeNull();
    expect(app.container.querySelector(".draft-card-time")?.textContent).toBe("2:05 PM");
});

it("shows older drafts by their day", () => {
    const {app} = mount([channel_draft(9, "lunch", "Old", new Date(2025, 10, 20, 9).getTime())]);
    expect(card_texts(app.container)).toEqual(["DenmarklunchNov 20"]);
});

it("renders the preview, with the plain text until then", async () => {
    const {app} = mount([channel_draft(9, "lunch", "**Soup**")]);
    const content = app.container.querySelector(".draft-card-content");
    expect(content?.querySelector(".draft-card-plain-text")?.textContent).toBe("**Soup**");
    await vi.waitFor(() => {
        expect(content?.querySelector(".draft-card-plain-text")).toBeNull();
    });
    expect(content?.textContent).toBe("**Soup**");
    expect(app.actions.calls).toContainEqual(["render_message", "**Soup**"]);
});

it("restores a draft into the compose box, in its conversation", () => {
    const {app, ids} = mount([channel_draft(9, "lunch", "Soup?")]);
    const compose = compose_controller(app.state);
    const requests: ComposeRequest[] = [];
    compose.handle_requests((request) => {
        requests.push(request);
    });
    button(app.container, ".draft-restore-button").click();
    flush();
    expect(compose.snapshot()).toMatchObject({
        open: true,
        content: "Soup?",
        recipient: {kind: "channel", channel_id: 9, topic: "lunch"},
    });
    expect(requests).toEqual([{kind: "focus", field: "content"}]);
    expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
    // Closing the box saves to the same draft.
    compose.cancel();
    expect(Object.keys(compose_drafts(app.state).get_all())).toEqual(ids);
});

it("deletes drafts, and undoes the deletion", () => {
    const {app, ids} = mount([channel_draft(9, "lunch", "Soup?"), dm_draft([12], "Hi")]);
    const store = compose_drafts(app.state);
    button(app.container, ".draft-delete-button").click();
    flush();
    expect(card_texts(app.container)).toHaveLength(1);
    expect(document.querySelector(".drafts-toast .toast-text")?.textContent).toBe(
        "1 draft was deleted.",
    );
    button(document.body, ".drafts-toast-undo-button").click();
    flush();
    expect(Object.keys(store.get_all()).toSorted()).toEqual([...ids].toSorted());
    expect(document.querySelector(".drafts-toast")).toBeNull();
});

it("copies a draft's text", async () => {
    const write_text = vi.fn();
    vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
    const {app} = mount([channel_draft(9, "lunch", "**Pizza** today?")]);
    const copy = button(app.container, 'button[aria-label="Copy draft"]');
    copy.click();
    await vi.waitFor(() => {
        flush();
        expect(copy.textContent).toBe("Copied!");
    });
    expect(write_text).toHaveBeenCalledExactlyOnceWith("**Pizza** today?");
    // The draft stays in the list, and is not restored.
    expect(window.location.hash).toBe("");
    expect(card_texts(app.container)).toHaveLength(1);
    vi.unstubAllGlobals();
});

it("selects drafts to delete many at once", () => {
    const {app} = mount([
        channel_draft(9, "lunch", "Soup?"),
        dm_draft([12], "Hi"),
        dm_draft([8], "Hamlet"),
    ]);
    const delete_selected = (): HTMLElement | null =>
        app.container.querySelector<HTMLElement>(".drafts-delete-selected-button");
    // As long as nothing is selected, there is nothing to delete.
    expect(delete_selected()).toBeNull();
    const select_first = button(app.container, ".draft-select-button", 0);
    expect(select_first.dataset["tooltip"]).toBe("Select draft");
    select_first.click();
    flush();
    expect(select_first.dataset["tooltip"]).toBe("Deselect draft");
    expect(delete_selected()?.dataset["tooltip"]).toBe("Delete all selected drafts");
    expect(delete_selected()?.textContent).toBe("Delete 1 selected");
    const select_all = button(app.container, ".drafts-select-all-button");
    select_all.click();
    flush();
    expect(select_all.getAttribute("aria-checked")).toBe("true");
    expect(delete_selected()?.textContent).toBe("Delete 3 selected");
    select_all.click();
    flush();
    expect(delete_selected()).toBeNull();
    button(app.container, ".draft-select-button", 1).click();
    button(app.container, ".draft-select-button", 2).click();
    flush();
    delete_selected()!.click();
    flush();
    expect(card_texts(app.container)).toHaveLength(1);
    expect(document.querySelector(".drafts-toast .toast-text")?.textContent).toBe(
        "2 drafts were deleted.",
    );
    button(document.body, ".drafts-toast-close-button").click();
    flush();
    expect(document.querySelector(".drafts-toast")).toBeNull();
});

it("follows changes from elsewhere", () => {
    const {app, ids} = mount([dm_draft([12], "Hi")]);
    const store = compose_drafts(app.state);
    store.add(channel_draft(9, "lunch", "Soup?"));
    flush();
    expect(card_texts(app.container)).toHaveLength(2);
    store.delete_synced(ids);
    flush();
    expect(card_texts(app.container)).toEqual(["DenmarklunchToday"]);
});

it("works from the keyboard", () => {
    const {app} = mount([
        channel_draft(9, "lunch", "Soup?", now),
        dm_draft([12], "Hi", now - 1000),
        dm_draft([8], "Hamlet", now - 2000),
    ]);
    const cards = (): HTMLElement[] => [
        ...app.container.querySelectorAll<HTMLElement>(".draft-card"),
    ];
    const press = (key: string): void => {
        document.activeElement?.dispatchEvent(
            new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}),
        );
        flush();
    };
    // With nothing focused, an arrow key goes to a draft.
    press("ArrowDown");
    expect(document.activeElement).toBe(cards()[0]);
    press("ArrowDown");
    expect(document.activeElement).toBe(cards()[1]);
    press("k");
    expect(document.activeElement).toBe(cards()[0]);
    if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
    }
    press("ArrowUp");
    expect(document.activeElement).toBe(cards()[2]);
    press("k");
    press("k");
    expect(document.activeElement).toBe(cards()[0]);
    press("Delete");
    expect(cards()).toHaveLength(2);
    expect(document.activeElement).toBe(cards()[0]);
    press("Enter");
    expect(compose_controller(app.state).snapshot().content).toBe("Hi");
    expect(window.location.hash).toBe("#narrow/dm/12-Othello.2C-the-Moor-of-Venice");
});

it.each(["Escape", "d"])("goes back to the view before on %s", async (key) => {
    window.location.hash = "#recent";
    await new Promise((resolve) => {
        window.addEventListener("hashchange", resolve, {once: true});
    });
    window.history.replaceState(null, "");
    app = render_with_app(() => {
        create_steps_to_view_before();
        return <DraftsView previous_narrow={{kind: "channel", channel_id: 9}} />;
    });
    window.location.hash = "#drafts";
    await new Promise((resolve) => {
        window.addEventListener("hashchange", resolve, {once: true});
    });
    document.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}));
    await vi.waitFor(() => {
        expect(window.location.hash).toBe("#recent");
    });
});

it("follows the day while it is open", () => {
    vi.useFakeTimers({toFake: ["Date", "setInterval", "clearInterval"]});
    vi.setSystemTime(new Date(2025, 10, 30, 23, 59));
    const {container} = mount([dm_draft([11], "Hello")]).app;
    const date = (): string | null | undefined =>
        container.querySelector(".draft-card-date")?.textContent;
    expect(date()).toBe("Today");

    vi.advanceTimersByTime(60_000);
    flush();
    expect(date()).toBe("Yesterday");
});
