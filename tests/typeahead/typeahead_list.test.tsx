import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import type {GroupItem, PersonItem} from "../../src/typeahead/people_ranking.ts";
import {PersonTypeaheadItem} from "../../src/typeahead/person_typeahead_item.tsx";
import type {TypeaheadNavigation} from "../../src/typeahead/typeahead_list.tsx";
import {TypeaheadList, create_typeahead_navigation} from "../../src/typeahead/typeahead_list.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_custom_profile_field} from "../fixtures/custom_profile_field.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const scroll_into_view = vi.fn();

beforeEach(() => {
    Element.prototype.scrollIntoView = scroll_into_view;
});

afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
});

function key(init: KeyboardEventInit): KeyboardEvent {
    return new KeyboardEvent("keydown", init);
}

it("draws the options in view, and the others once the user goes to them", () => {
    const letters = (prefix: string, count: number): string[] =>
        Array.from({length: count}, (_, index) => `${prefix}${index}`);
    const [items, set_items] = createSignal(letters("a", 14));
    let navigation: TypeaheadNavigation | undefined;
    const app = render_with_app(() => {
        navigation = create_typeahead_navigation(items);
        return (
            <TypeaheadList
                id="list"
                label="Letters"
                items={items()}
                navigation={navigation}
                on_select={() => undefined}
                render_item={(item) => <span>{item}</span>}
            />
        );
    });
    const names = (): (string | null)[] =>
        [...app.container.querySelectorAll('[role="option"]')].map((option) => option.textContent);
    expect(names()).toEqual(letters("a", 14).slice(0, 10));
    const first = app.container.querySelector('[role="option"]')!;
    expect(first.getAttribute("aria-setsize")).toBe("14");
    expect(first.getAttribute("aria-posinset")).toBe("1");

    // The last one is drawn before it scrolls into view.
    scroll_into_view.mockClear();
    navigation!.handle_key(key({key: "ArrowUp"}));
    flush();
    expect(names()).toEqual(letters("a", 14));
    expect(scroll_into_view).toHaveBeenCalledOnce();

    set_items(letters("b", 12));
    flush();
    expect(names()).toEqual(letters("b", 10));
    const list = app.container.querySelector('[role="listbox"]')!;
    list.scrollTop = 5;
    list.dispatchEvent(new Event("scroll"));
    flush();
    expect(names()).toEqual(letters("b", 12));
    app.dispose();
});

it("reaches up to what cuts it off", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
        this: Element,
    ) {
        return this.id === "sheet" ? new DOMRect(0, 100, 300, 500) : new DOMRect(0, 200, 300, 300);
    });
    const app = render_with_app(() => (
        <div id="sheet" style={{overflow: "auto"}}>
            <TypeaheadList
                id="list"
                label="Letters"
                items={["a"]}
                navigation={create_typeahead_navigation(() => ["a"])}
                on_select={() => undefined}
                render_item={(item) => <span>{item}</span>}
            />
        </div>
    ));
    // From the sheet's top at 100 to the list's end at 500, less the gap
    // to the field.
    expect(
        app.container
            .querySelector<HTMLElement>(".typeahead-menu")!
            .style.getPropertyValue("--typeahead-room"),
    ).toBe("396px");
    app.dispose();
});

it("moves the highlight with wrapping, and resets it when the items change", () => {
    const [items, set_items] = createSignal(["a", "b", "c"]);
    const picked: string[] = [];
    let navigation: TypeaheadNavigation | undefined;
    const app = render_with_app(() => {
        navigation = create_typeahead_navigation(items);
        return (
            <TypeaheadList
                id="list"
                label="Letters"
                items={items()}
                navigation={navigation}
                on_select={(item) => {
                    picked.push(item);
                }}
                render_item={(item) => <span>{item}</span>}
                option_label={(item) => (item === "b" ? "New" : undefined)}
                footer="Hint"
                placement="below"
            />
        );
    });
    const nav = navigation!;
    const listbox = app.container.querySelector('[role="listbox"]')!;
    expect(listbox.getAttribute("aria-label")).toBe("Letters");
    expect(app.container.querySelector(".typeahead-below")).not.toBeNull();
    expect(app.container.querySelector(".typeahead-option-label")!.textContent).toBe("New");
    expect(app.container.querySelector(".typeahead-footer")!.textContent).toBe("Hint");

    expect(nav.handle_key(key({key: "ArrowUp"}))).toBe("moved");
    flush();
    expect(nav.active_index()).toBe(2);
    expect(scroll_into_view).toHaveBeenCalled();
    expect(nav.handle_key(key({key: "ArrowDown"}))).toBe("moved");
    flush();
    expect(nav.active_index()).toBe(0);
    expect(nav.handle_key(key({key: "Tab"}))).toBe("select");
    expect(nav.handle_key(key({key: "Tab", shiftKey: true}))).toBeUndefined();
    expect(nav.handle_key(key({key: "Enter", ctrlKey: true}))).toBeUndefined();
    expect(nav.handle_key(key({key: "Enter", isComposing: true}))).toBeUndefined();
    expect(nav.handle_key(key({key: "Escape"}))).toBe("close");
    expect(nav.handle_key(key({key: "[", ctrlKey: true}))).toBe("close");
    expect(nav.handle_key(key({key: "x"}))).toBeUndefined();

    nav.set_active_index(1);
    flush();
    set_items(["d", "e"]);
    flush();
    expect(nav.active_index()).toBe(0);
    app.container.querySelectorAll<HTMLElement>('[role="option"]')[1]!.click();
    expect(picked).toEqual(["e"]);

    set_items([]);
    flush();
    expect(app.container.querySelector('[role="listbox"]')).toBeNull();
    expect(nav.handle_key(key({key: "ArrowDown"}))).toBeUndefined();
    app.dispose();
});

it("shows items under headings, and moves through all of them", () => {
    let navigation: TypeaheadNavigation | undefined;
    const [items, set_items] = createSignal(["a1", "a2", "b1"]);
    const app = render_with_app(() => {
        navigation = create_typeahead_navigation(items);
        return (
            <TypeaheadList
                id="list"
                label="Letters"
                items={items()}
                navigation={navigation}
                on_select={() => undefined}
                render_item={(item) => <span>{item}</span>}
                heading={(item) => (item.startsWith("x") ? undefined : item[0]!.toUpperCase())}
            />
        );
    });
    const groups = (): (string | null)[][] =>
        [...app.container.querySelector('[role="listbox"]')!.children].map((group) => [
            group.getAttribute("role"),
            group.querySelector(`#${group.getAttribute("aria-labelledby") ?? "none"}`)
                ?.textContent ?? null,
            ...[...group.querySelectorAll('[role="option"]')].map((option) => option.textContent),
        ]);
    expect(groups()).toEqual([
        ["group", "A", "a1", "a2"],
        ["group", "B", "b1"],
    ]);
    // A click on a heading leaves the focus in the field.
    const press = new MouseEvent("mousedown", {bubbles: true, cancelable: true});
    app.container.querySelector(".typeahead-heading")!.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    navigation!.handle_key(key({key: "ArrowUp"}));
    flush();
    expect(app.container.querySelector(".current-option")!.textContent).toBe("b1");

    set_items(["b1", "x1", "x2"]);
    flush();
    expect(groups()).toEqual([
        ["group", "B", "b1"],
        ["none", null, "x1", "x2"],
    ]);
    expect(
        [...app.container.querySelectorAll('[role="option"]')].map((option) => option.id),
    ).toEqual(["list-option-0", "list-option-1", "list-option-2"]);
    app.dispose();
});

it("shows people, groups and wildcards", () => {
    const user = make_user({user_id: 5, full_name: "Polonius"});
    const items: (PersonItem | GroupItem)[] = [
        {type: "user", user},
        {type: "user_group", group: make_user_group({id: 1, name: "role:members"})},
        {
            type: "user_group",
            group: make_user_group({id: 2, name: "support", description: "Helpers"}),
        },
        {type: "broadcast", name: "everyone", idx: 1},
    ];
    const app = render_with_app(() =>
        items.map((item) => <PersonTypeaheadItem item={item} is_dm={false} />),
    );
    expect(
        [...app.container.querySelectorAll(".typeahead-item-content")].map(
            (element) => element.textContent,
        ),
    ).toEqual([
        "Polonius",
        "Everyone except guests",
        "supportHelpers",
        "everyoneNotify all channel subscribers",
    ]);
    expect(app.container.querySelector("img")!.getAttribute("src")).toBe("/avatar/5");
    app.dispose();

    const names_only = render_with_app(() =>
        [
            {type: "user" as const, user: {...user, delivery_email: "polonius@zulip.com"}},
            ...items.slice(2),
        ].map((item) => <PersonTypeaheadItem item={item} is_dm={false} name_only />),
    );
    expect(names_only.container.textContent).toBe(
        "PoloniussupporteveryoneNotify all channel subscribers",
    );
    names_only.dispose();
});

it("shows a guest's label and the email the user can see", () => {
    const user = make_user({
        user_id: 5,
        full_name: "Polonius",
        is_guest: true,
        delivery_email: "polonius@zulip.com",
    });
    const app = render_with_app(() => <PersonTypeaheadItem item={{type: "user", user}} is_dm />);
    expect(app.container.querySelector(".typeahead-item-content")!.textContent).toBe(
        "Polonius Guestpolonius@zulip.com",
    );
    app.dispose();
});

it("shows the user's pronouns before the email, as the web app", () => {
    const user = make_user({
        user_id: 5,
        full_name: "Polonius",
        delivery_email: "polonius@zulip.com",
        profile_data: {3: {value: "he/him", rendered_value: null}},
    });
    const app = render_with_app(
        () => <PersonTypeaheadItem item={{type: "user", user}} is_dm={false} />,
        {
            state: make_app_state({
                custom_profile_fields: [
                    make_custom_profile_field({
                        id: 3,
                        type: 8,
                        order: 1,
                        name: "Pronouns",
                    }),
                ],
            }),
        },
    );
    expect(app.container.querySelector(".typeahead-item-pronouns")!.textContent).toBe("he/him,");
    expect(app.container.querySelector(".typeahead-item-content")!.textContent).toBe(
        "Poloniushe/him,polonius@zulip.com",
    );
    app.update((draft) => {
        draft.custom_profile_fields = [];
    });
    expect(app.container.querySelector(".typeahead-item-pronouns")).toBeNull();
    app.dispose();
});

it("shows a user's status emoji, live", () => {
    const user = make_user({user_id: 5, full_name: "Polonius"});
    const app = render_with_app(
        () => <PersonTypeaheadItem item={{type: "user", user}} is_dm={false} />,
        {
            state: make_app_state({
                user_status_emoji: {
                    5: {emoji_name: "octopus", emoji_code: "1f419", reaction_type: "unicode_emoji"},
                },
                realm_emoji: {
                    7: {
                        id: "7",
                        name: "parrot",
                        source_url: "/user_avatars/parrot.gif",
                        still_url: null,
                        deactivated: false,
                        author_id: null,
                    },
                },
            }),
        },
    );
    const status = (): Element | null =>
        app.container.querySelector(".typeahead-item-status-emoji");
    expect(status()!.getAttribute("src")).toBe(
        "/static/generated/emoji/images-google-64/1f419.png",
    );
    // The "text" emoji set shows Google's images here, as in Zulip.
    app.update((draft) => {
        draft.user_settings.emojiset = "text";
    });
    expect(status()!.getAttribute("src")).toBe(
        "/static/generated/emoji/images-google-64/1f419.png",
    );
    app.update((draft) => {
        draft.user_settings.emojiset = "twitter";
    });
    expect(status()!.getAttribute("src")).toBe(
        "/static/generated/emoji/images-twitter-64/1f419.png",
    );
    app.update((draft) => {
        draft.user_status_emoji[5] = {
            emoji_name: "parrot",
            emoji_code: "7",
            reaction_type: "realm_emoji",
        };
    });
    flush();
    expect(status()!.getAttribute("src")).toBe("/user_avatars/parrot.gif");
    app.update((draft) => {
        draft.user_status_emoji[5] = {
            emoji_name: "zulip",
            emoji_code: "zulip",
            reaction_type: "zulip_extra_emoji",
        };
    });
    flush();
    expect(status()!.getAttribute("src")).toContain("zulip.png");
    app.update((draft) => {
        draft.user_status_emoji[5] = {
            emoji_name: "gone",
            emoji_code: "99",
            reaction_type: "realm_emoji",
        };
    });
    flush();
    expect(status()).toBeNull();
    app.dispose();
});
