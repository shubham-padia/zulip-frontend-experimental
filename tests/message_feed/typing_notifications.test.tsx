import {afterEach, describe, expect, it} from "vitest";

import {
    TypingNotifications,
    typing_notification_text,
} from "../../src/message_feed/typing_notifications.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    document.body.replaceChildren();
});

describe("typing_notification_text", () => {
    const hamlet = "King Hamlet";
    const othello = "Othello, the Moor of Venice";
    const cordelia = "Cordelia, Lear's daughter";

    it("names up to three typists, and counts the others", () => {
        const text = (...names: string[]): string => typing_notification_text(names, false);
        expect(text()).toBe("");
        expect(text(hamlet)).toBe("King Hamlet is typing");
        expect(text(hamlet, othello)).toBe(
            "King Hamlet and Othello, the Moor of Venice are typing",
        );
        expect(text(hamlet, othello, cordelia)).toBe("King, Othello, and Cordelia are typing");
        expect(text(hamlet, othello, cordelia, "Iago")).toBe(
            "King, Othello, and 2 others are typing",
        );
    });

    it("counts more than two typists on a phone", () => {
        const text = (...names: string[]): string => typing_notification_text(names, true);
        expect(text()).toBe("");
        expect(text(hamlet)).toBe("King Hamlet is typing");
        expect(text(hamlet, othello)).toBe("King and Othello are typing");
        expect(text(hamlet, othello, cordelia)).toBe("3 people are typing");
    });

    it("inserts names as text, not as message syntax", () => {
        expect(typing_notification_text(["{full_name} <b>'x'</b>"], false)).toBe(
            "{full_name} <b>'x'</b> is typing",
        );
    });
});

describe("TypingNotifications", () => {
    const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

    function render(narrow: Narrow): ReturnType<typeof render_with_app> {
        return render_with_app(() => <TypingNotifications narrow={narrow} />, {
            state: make_app_state({
                users: {
                    ...make_app_state().users,
                    13: make_user({user_id: 13, full_name: "Cordelia, Lear's daughter"}),
                },
            }),
        });
    }

    function region(container: HTMLElement): HTMLElement {
        const element = container.querySelector<HTMLElement>(".typing-notifications");
        if (element === null) {
            throw new Error("No typing line");
        }
        return element;
    }

    it("updates live with the narrow's typists", () => {
        const app = render(lunch);
        const line = region(app.container);
        expect(line.getAttribute("aria-live")).toBe("polite");
        expect(line.classList.contains("typing-notifications-shown")).toBe(false);
        expect(line.textContent).toBe("");

        app.update((draft) => {
            draft.typing_user_ids["topic:9:lunch"] = [8];
        });
        expect(line.classList.contains("typing-notifications-shown")).toBe(true);
        expect(line.querySelectorAll(".typing-notifications-dot")).toHaveLength(3);
        expect(line.textContent).toBe("King Hamlet is typing");

        app.update((draft) => {
            draft.typing_user_ids["topic:9:lunch"] = [8, 12];
        });
        expect(line.textContent).toBe("King Hamlet and Othello, the Moor of Venice are typing");

        app.update((draft) => {
            draft.typing_user_ids["topic:9:lunch"] = [8, 12, 13];
        });
        expect(line.textContent).toBe("King, Othello, and Cordelia are typing");

        app.update((draft) => {
            draft.typing_user_ids = {};
        });
        expect(line.classList.contains("typing-notifications-shown")).toBe(false);
        expect(line.textContent).toBe("");
    });

    it("leaves out a typist once they are muted", () => {
        const app = render({kind: "dm", user_ids: [8, 12]});
        const line = region(app.container);
        app.update((draft) => {
            draft.typing_user_ids["dm:8,12"] = [8, 12];
        });
        expect(line.textContent).toBe("King Hamlet and Othello, the Moor of Venice are typing");
        app.update((draft) => {
            draft.muted_users[12] = 1_764_000_000;
        });
        expect(line.textContent).toBe("King Hamlet is typing");
    });

    it("shows nothing for typists of other conversations", () => {
        const app = render(lunch);
        app.update((draft) => {
            draft.typing_user_ids["topic:9:dinner"] = [8];
            draft.typing_user_ids["dm:8"] = [8];
        });
        expect(region(app.container).textContent).toBe("");
    });
});
