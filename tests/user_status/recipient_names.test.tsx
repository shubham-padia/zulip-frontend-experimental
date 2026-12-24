import {expect, it} from "vitest";

import {RecipientNames} from "../../src/user_status/recipient_names.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

it("lists the other people with their status emoji", () => {
    const app = render_with_app(() => (
        <>
            <p>
                <RecipientNames user_ids={[12, 8, 11]} />
            </p>
            <p>
                <RecipientNames user_ids={[]} />
            </p>
        </>
    ));
    const [group, own] = app.container.querySelectorAll("p");
    app.update((state) => {
        state.user_status_emoji[8] = {
            emoji_name: "octopus",
            emoji_code: "1f419",
            reaction_type: "unicode_emoji",
        };
    });
    expect(group?.textContent).toBe("King Hamlet and Othello, the Moor of Venice");
    // The emoji comes right after its user's name.
    const emoji = group?.querySelector(":scope [data-tooltip=':octopus:']");
    expect(emoji?.previousSibling?.textContent).toBe("King Hamlet");
    expect(group?.querySelectorAll(":scope img")).toHaveLength(1);
    // A conversation with oneself has one's own name.
    expect(own?.textContent).toBe("Iago");
    app.dispose();
});

it("labels guests and bots, and strikes the names of deactivated users through", () => {
    const app = render_with_app(() => <RecipientNames user_ids={[12, 8, 11]} />);
    app.update((state) => {
        state.users[8]!.is_guest = true;
        state.users[12]!.is_bot = true;
        state.users[12]!.is_active = false;
    });
    expect(app.container.textContent).toBe("King Hamlet Guest and Othello, the Moor of Venice Bot");
    expect(app.container.querySelector(".deactivated-person-name")?.textContent).toBe(
        "Othello, the Moor of Venice",
    );
    app.update((state) => {
        state.muted_users[8] = 1;
        state.muted_users[12] = 1;
    });
    expect(app.container.textContent).toBe("Muted user and Muted user (guest)");
    app.dispose();
});
