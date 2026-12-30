import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {MemberFinder} from "../../src/member_table/member_finder.tsx";
import {subscriber_suggestions} from "../../src/settings/group_pills.ts";
import {use_app} from "../../src/state/app_context.ts";
import {find_by_name} from "../fixtures/accessible_name.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import {
    finder_field,
    finder_names,
    finder_notes,
    finder_rows,
    press_in_finder,
    type_in_finder,
} from "../fixtures/member_finder.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;
// Whom each request added and removed.
let requests: [readonly number[], readonly number[]][] = [];

beforeEach(() => {
    requests = [];
    vi.spyOn(HTMLInputElement.prototype, "select");
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.restoreAllMocks();
});

// The members of group 5. Adding and removing work at once, unless the
// server refuses.
function render_finder(refuse = false, before_add?: () => void): HTMLElement {
    const names = [
        "Anna Alder",
        "Anna Birch",
        "Ben Cedar",
        "Berta Dogwood",
        "Beth Elm",
        "Bella Fir",
        "Bernd Gum",
        "Bea Hazel",
    ];
    function Finder(): ReturnType<typeof MemberFinder> {
        const {state} = use_app();
        const member_ids = (): Set<number> => new Set(state.user_groups[5]!.members);
        const change = async (add: readonly number[], remove: readonly number[]): Promise<void> => {
            requests.push([add, remove]);
            await Promise.resolve();
            if (refuse) {
                throw new ApiError({
                    msg: "No such luck.",
                    code: "BAD_REQUEST",
                    http_status: 400,
                });
            }
            rendered!.update((draft) => {
                draft.user_groups[5]!.members = [
                    ...draft.user_groups[5]!.members.filter((id) => !remove.includes(id)),
                    ...add,
                ];
            });
        };
        return (
            <MemberFinder
                label="Members"
                user_ids={member_ids()}
                manager_ids={new Set([1])}
                can_add
                suggest={(query) =>
                    subscriber_suggestions(query, state, {pills: [], subscriber_ids: member_ids()})
                }
                on_add={async (items) => {
                    before_add?.();
                    const user_ids = items
                        .flatMap((item) => {
                            if (item.type === "user") {
                                return item.user.user_id;
                            }
                            return item.type === "user_group" ? item.group.members : [];
                        })
                        .filter((id) => !member_ids().has(id));
                    await change(user_ids, []);
                    return {user_ids, group_ids: [], lines: []};
                }}
                can_undo_add={() => true}
                on_undo_add={async ({user_ids}) => change([], user_ids)}
                remove_label="Remove"
                can_remove={() => true}
                is_removing={() => false}
                on_remove={(member) => {
                    void change([], [member.id]);
                }}
                can_restore={() => true}
                on_restore={async (member) => change([member.id], [])}
                not_in_text="Not in"
                in_text="In"
                nobody_called_text={(query) => `Nobody: ${query}`}
                empty_text="Empty"
            />
        );
    }
    rendered = render_with_app(() => <Finder />, {
        state: make_app_state({
            users: Object.fromEntries(
                names.map((full_name, index) => [
                    index + 1,
                    make_user({user_id: index + 1, full_name, delivery_email: null}),
                ]),
            ),
            current_user_id: 1,
            user_groups: {
                5: make_user_group({id: 5, members: [1]}),
                6: make_user_group({id: 6, name: "beekeepers", members: [3, 4]}),
            },
        }),
    });
    document.body.append(rendered.container);
    return rendered.container;
}

async function click(container: HTMLElement, name: string): Promise<void> {
    const button =
        [...container.querySelectorAll("button")].find(({textContent}) => textContent === name) ??
        find_by_name(container, name);
    button.focus();
    button.click();
    await press_in_finder(container, "Shift");
}

describe("MemberFinder", () => {
    it("adds the first person with Enter, and nobody else with a second one", async () => {
        const container = render_finder();
        type_in_finder(container, "be");
        // People come before a group, which would add several.
        expect(finder_names(container, "Not in")).toEqual([
            "Bea Hazel",
            "Bella Fir",
            "Ben Cedar",
            "Bernd Gum",
            "Berta Dogwood",
        ]);
        expect(finder_rows(container, "Not in")[0]).toContain("Enter");
        expect(finder_notes(container)).toEqual(["Nobody: be"]);

        await press_in_finder(container, "ArrowDown");
        await press_in_finder(container, "ArrowDown");
        await press_in_finder(container, "ArrowUp");
        expect(finder_rows(container, "Not in")[1]).toContain("Enter");
        await press_in_finder(container, "Enter");
        expect(finder_names(container, "Added just now")).toEqual(["Bella Fir"]);
        expect(container.querySelector("[role=status]")?.textContent).toBe("Added: Bella Fir.");
        // The next name can be typed over the last one.
        expect(document.activeElement).toBe(finder_field(container));
        expect(finder_field(container).value).toBe("be");
        await press_in_finder(container, "Enter");
        expect(finder_names(container, "Added just now")).toEqual(["Bella Fir"]);
        await press_in_finder(container, "ArrowDown");
        await press_in_finder(container, "Enter");
        expect(finder_names(container, "Added just now")).toEqual(["Bea Hazel", "Bella Fir"]);
    });

    it("offers people before bots, for Enter", () => {
        const container = render_finder();
        rendered!.update((draft) => {
            draft.users[3]!.is_bot = true;
            draft.users[3]!.full_name = "Be a bot";
        });
        type_in_finder(container, "be");
        expect(finder_names(container, "Not in")[0]).toBe("Bea Hazel");
        type_in_finder(container, "be a");
        expect(finder_names(container, "Not in")[0]).toBe("Be a bot Bot");
    });

    it("brings into view what was found, and what the arrow keys choose", async () => {
        const container = render_finder();
        const shown: string[] = [];
        Element.prototype.scrollIntoView = function (this: Element): void {
            const name = this.querySelector(".member-finder-name")?.textContent;
            shown.push(name ?? this.tagName);
        };
        type_in_finder(container, "be");
        expect(shown).toEqual(["INPUT", "Bea Hazel"]);
        await press_in_finder(container, "ArrowDown");
        expect(shown.slice(2)).toEqual(["INPUT", "Bella Fir"]);
        // Somebody who is in already.
        type_in_finder(container, "anna alder");
        expect(shown.slice(4)).toEqual(["INPUT", "Anna Alder"]);
        // Others join and leave, also the first of those found.
        type_in_finder(container, "be");
        expect(shown.slice(6)).toEqual(["INPUT", "Bea Hazel"]);
        for (const members of [[1, 2], [1, 2, 8], [1]]) {
            rendered!.update((draft) => {
                draft.user_groups[5]!.members = members;
            });
        }
        expect(shown).toHaveLength(8);
        type_in_finder(container, "");
        expect(shown).toHaveLength(8);
        Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    });

    it("shows more than the first five that match", async () => {
        const container = render_finder();
        type_in_finder(container, "be");
        await click(container, "Show 2 more");
        expect(finder_names(container, "Not in").slice(5)).toEqual(["Beth Elm", "beekeepers"]);
        // Up goes to the last from none.
        type_in_finder(container, "bee");
        expect(finder_rows(container, "Not in")).toEqual(["beekeepers | 2 people | Add"]);
        await press_in_finder(container, "ArrowUp");
        expect(finder_rows(container, "Not in")[0]).toContain("Enter");
    });

    it("adds a pasted list of names", async () => {
        const container = render_finder();
        const event = new Event("paste", {bubbles: true, cancelable: true});
        Object.assign(event, {
            clipboardData: {getData: () => "Ben Cedar\nBeth Elm\n\nAnna Alder\nNobody Known\n"},
        });
        finder_field(container).dispatchEvent(event);
        flush();
        expect(finder_names(container, "Not in")).toEqual(["Ben Cedar", "Beth Elm"]);
        expect(finder_notes(container)).toEqual([
            "Already in, or unknown: Anna Alder, Nobody Known",
        ]);
        await click(container, "Add all 2");
        expect(finder_names(container, "Added just now")).toEqual(["Ben Cedar", "Beth Elm"]);
        expect(finder_field(container).value).toBe("Anna Alder, Nobody Known");
    });

    it("finds a person by their id, and says when nobody matches", () => {
        const container = render_finder();
        type_in_finder(container, "3,");
        expect(finder_names(container, "Not in")).toEqual(["Ben Cedar"]);
        type_in_finder(container, "zoe");
        expect(finder_notes(container)).toEqual(["Nobody: zoe"]);
        rendered!.update((draft) => {
            draft.user_groups[5]!.members = [];
        });
        type_in_finder(container, "");
        expect(finder_notes(container)).toEqual(["Empty"]);
    });

    it("opens the card of a person and of a group", async () => {
        const container = render_finder();
        const card_button = (name: string): HTMLButtonElement => {
            type_in_finder(container, name);
            return container.querySelector<HTMLButtonElement>(".member-finder-person")!;
        };
        for (const name of ["beekeepers", "Anna Alder"]) {
            const button = card_button(name);
            expect(button.textContent).toContain(name);
            button.click();
            await press_in_finder(container, "Shift");
            expect(button.ariaExpanded).toBe("true");
        }
    });

    it("keeps the rest of a list in which only one name was found", async () => {
        const container = render_finder();
        type_in_finder(container, "Ben Cedar, Sam");
        await press_in_finder(container, "Enter");
        expect(finder_names(container, "Added just now")).toEqual(["Ben Cedar"]);
        expect(finder_field(container).value).toBe("Sam");
    });

    it("says of a list with nobody to add that they are in, or unknown", () => {
        const container = render_finder();
        type_in_finder(container, "Anna Alder, Sam");
        expect(finder_notes(container)).toEqual(["Already in, or unknown: Anna Alder, Sam"]);
    });

    it("offers a group again only once somebody of it is left to add", async () => {
        const container = render_finder();
        type_in_finder(container, "beekeepers");
        await click(container, "Add beekeepers");
        expect(finder_names(container, "Added just now")).toEqual(["beekeepers"]);
        expect(finder_names(container, "Not in")).toEqual([]);
        rendered!.update((draft) => {
            draft.user_groups[5]!.members = [1, 3];
        });
        await click(container, "Add beekeepers");
        // Undo takes out all of them.
        await click(container, "Undo beekeepers");
        expect(requests.at(-1)).toEqual([[], [3, 4]]);
    });

    it("keeps the Undo of a group whose last people somebody else adds first", async () => {
        const join = (user_ids: number[]): void => {
            rendered!.update((draft) => {
                draft.user_groups[5]!.members = [1, ...user_ids];
            });
        };
        let joined: number[] | undefined;
        const container = render_finder(false, () => {
            if (joined !== undefined) {
                join(joined);
            }
        });
        type_in_finder(container, "beekeepers");
        await click(container, "Add beekeepers");
        join([3]);
        joined = [3, 4];
        await click(container, "Add beekeepers");
        await click(container, "Undo beekeepers");
        expect(requests.at(-1)).toEqual([[], [3, 4]]);
    });

    it("marks who is deactivated", () => {
        const container = render_finder();
        rendered!.update((draft) => {
            draft.users[2]!.is_active = false;
            draft.user_groups[5]!.members = [1, 2];
        });
        expect(finder_rows(container, "Members")).toContain("Anna Birch | Deactivated | Remove");
    });

    it("shows who was added first, until somebody else is typed", async () => {
        const container = render_finder();
        type_in_finder(container, "ben");
        await press_in_finder(container, "Enter");
        const lists = [...container.querySelectorAll("ul")].map((list) => list.ariaLabel);
        expect(lists).toEqual(["Added just now"]);
        expect(finder_notes(container)).toEqual([]);
        type_in_finder(container, "beth");
        expect(finder_names(container, "Added just now")).toEqual([]);
        type_in_finder(container, "");
        expect(finder_names(container, "Added just now")).toEqual(["Ben Cedar"]);
    });

    it("adds nobody left from a list with a second Enter", async () => {
        const container = render_finder();
        type_in_finder(container, "Ben Cedar, Beth Elm, Bernd");
        await press_in_finder(container, "Enter");
        expect(finder_field(container).value).toBe("Bernd");
        expect(container.querySelector("[role=status]")?.textContent).toBe(
            "Added: Ben Cedar and Beth Elm.",
        );
        await press_in_finder(container, "Enter");
        expect(requests).toEqual([[[3, 5], []]]);
    });

    it("undoes an addition once, however often it is clicked", async () => {
        const container = render_finder();
        type_in_finder(container, "ben");
        await press_in_finder(container, "Enter");
        const undo = find_by_name(container, "Undo Ben Cedar");
        undo.click();
        flush();
        undo.click();
        await press_in_finder(container, "Shift");
        expect(requests.filter(([, remove]) => remove.length > 0)).toEqual([[[], [3]]]);
    });

    it("lists who was just removed only once in a search", async () => {
        const container = render_finder();
        type_in_finder(container, "anna alder");
        await click(container, "Remove Anna Alder");
        expect(finder_names(container, "Not in")).toEqual([]);
        expect(finder_rows(container, "Members")).toEqual(["Anna Alder(you) | Removed | Undo"]);
    });

    it("finds a group with an @", () => {
        const container = render_finder();
        type_in_finder(container, "@bee");
        expect(finder_names(container, "Not in")).toEqual(["beekeepers"]);
        type_in_finder(container, "@anna a");
        expect(finder_names(container, "Members")).toEqual(["Anna Alder(you)"]);
    });

    it("keeps who was removed in place until the list is left", async () => {
        const container = render_finder();
        type_in_finder(container, "ben cedar");
        await press_in_finder(container, "Enter");
        // While nothing is typed, whoever was added comes first.
        type_in_finder(container, "");
        expect(finder_rows(container, "Members")).toEqual([
            "Anna Alder(you) | (hidden) | Can manage | Remove",
        ]);
        await click(container, "Undo Ben Cedar");
        expect(finder_names(container, "Added just now")).toEqual([]);

        await click(container, "Remove Anna Alder");
        expect(finder_rows(container, "Members")).toEqual(["Anna Alder(you) | Removed | Undo"]);
        // The focus stays in the row.
        expect(document.activeElement?.textContent).toBe("Undo");
        await click(container, "Undo Anna Alder");
        expect(finder_rows(container, "Members")).toEqual([
            "Anna Alder(you) | (hidden) | Can manage | Remove",
        ]);
        expect(document.activeElement?.ariaLabel).toBe("Remove");
    });

    it("counts who is listed below the heading, without those removed", async () => {
        const container = render_finder();
        const heading = (): string | undefined =>
            [...container.querySelectorAll("h3")].at(-1)?.textContent;
        rendered!.update((draft) => {
            draft.user_groups[5]!.members = [1, 2];
        });
        expect(heading()).toBe("In21 can manage");
        type_in_finder(container, "ben");
        await press_in_finder(container, "Enter");
        type_in_finder(container, "");
        expect(heading()).toBe("In21 can manage");
        await click(container, "Remove Anna Alder");
        expect(heading()).toBe("In1");
    });

    it("keeps the row and its focus when the server is slow to say who is back", async () => {
        const container = render_finder();
        let members: number[] = [];
        await click(container, "Remove Anna Alder");
        const {update} = rendered!;
        rendered!.update = (change) => {
            // The event comes after the answer to the request.
            setTimeout(() => {
                update(change);
                members = [...rendered!.state.user_groups[5]!.members];
            }, 5);
        };
        const row = container.querySelector("[data-user-id='1']");
        await click(container, "Undo Anna Alder");
        expect(finder_rows(container, "Members")).toEqual(["Anna Alder(you) | Removed | Undo"]);
        await vi.waitFor(() => {
            expect(members).toEqual([1]);
        });
        expect(container.querySelector("[data-user-id='1']")).toBe(row);
        expect(document.activeElement?.ariaLabel).toBe("Remove");
    });

    it("says why somebody could not be added", async () => {
        const container = render_finder(true);
        type_in_finder(container, "ben cedar");
        await press_in_finder(container, "Enter");
        expect(container.querySelector("[role=alert]")?.textContent).toBe("No such luck.");
        expect(finder_names(container, "Added just now")).toEqual([]);
        expect(finder_names(container, "Not in")).toEqual(["Ben Cedar"]);
        type_in_finder(container, "beth");
        expect(container.querySelector("[role=alert]")).toBeNull();
    });
});
