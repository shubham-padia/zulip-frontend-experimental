import type {JSX} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {MessageReactions} from "../../src/message_feed/message_reactions.tsx";
import {use_app} from "../../src/state/app_context.ts";
import type {Reaction} from "../../src/state/types.ts";
import {make_app_state, make_channel_message} from "../fixtures/app_state.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    document.body.replaceChildren();
});

function FirstMessage(): JSX.Element {
    const {state} = use_app();
    return <MessageReactions message={state.messages[1]!} />;
}

const thumbs_up = {emoji_name: "+1", emoji_code: "1f44d", reaction_type: "unicode_emoji"} as const;

function render_reactions(reactions: Reaction[]): ReturnType<typeof render_with_app> {
    return render_with_app(() => <FirstMessage />, {
        state: {...make_app_state(), messages: {1: make_channel_message({id: 1, reactions})}},
    });
}

function pills(container: HTMLElement): HTMLButtonElement[] {
    return [...container.querySelectorAll<HTMLButtonElement>(".message-reaction")];
}

it("shows one pill per emoji with its count, tinting mine", () => {
    const app = render_reactions([
        {...thumbs_up, user_id: 8},
        {...thumbs_up, user_id: 11},
        {emoji_name: "zulip", emoji_code: "zulip", reaction_type: "zulip_extra_emoji", user_id: 8},
        {emoji_name: "octopus", emoji_code: "42", reaction_type: "realm_emoji", user_id: 12},
    ]);
    const [thumbs, zulip, octopus] = pills(app.container);
    expect(thumbs!.textContent).toBe("2");
    expect(thumbs!.querySelector("img")!.getAttribute("src")).toBe(
        "/static/generated/emoji/images-google-64/1f44d.png",
    );
    expect(thumbs!.classList.contains("message-reaction-reacted")).toBe(true);
    expect(thumbs!.getAttribute("aria-pressed")).toBe("true");
    expect(thumbs!.title).toBe("You (click to remove) and King Hamlet reacted with :+1:");
    expect(zulip!.querySelector("img")!.getAttribute("src")).toBe(
        "/static/generated/emoji/images-google-64/zulip.png",
    );
    expect(zulip!.classList.contains("message-reaction-reacted")).toBe(false);
    expect(octopus!.textContent).toBe(":octopus:1");
    expect(octopus!.title).toBe("Othello, the Moor of Venice reacted with :octopus:");
    app.dispose();
});

it("shows emoji in the user's emoji set, or by name, live", () => {
    const app = render_reactions([
        {...thumbs_up, user_id: 8},
        {emoji_name: "zulip", emoji_code: "zulip", reaction_type: "zulip_extra_emoji", user_id: 8},
    ]);
    const sources = (): (string | null)[] =>
        pills(app.container).map(
            (pill) => pill.querySelector("img")?.getAttribute("src") ?? pill.textContent,
        );
    app.update((state) => {
        state.user_settings.emojiset = "twitter";
    });
    expect(sources()).toEqual([
        "/static/generated/emoji/images-twitter-64/1f44d.png",
        "/static/generated/emoji/images-twitter-64/zulip.png",
    ]);
    app.update((state) => {
        state.user_settings.emojiset = "text";
    });
    expect(sources()).toEqual([":+1:1", ":zulip:1"]);
    app.dispose();
});

it("shows an emoji's name when its image fails", () => {
    const app = render_reactions([{...thumbs_up, user_id: 8}]);
    app.container.querySelector("img")!.dispatchEvent(new Event("error"));
    flush();
    expect(pills(app.container)[0]!.textContent).toBe(":+1:1");
    app.dispose();
});

it("toggles my reaction on click", () => {
    const app = render_reactions([{...thumbs_up, user_id: 8}]);
    pills(app.container)[0]!.click();
    expect(app.actions.calls).toEqual([["toggle_reaction", 1, thumbs_up]]);
    app.dispose();
});

it("ignores a failed toggle", async () => {
    const app = render_with_app(() => <FirstMessage />, {
        state: {
            ...make_app_state(),
            messages: {1: make_channel_message({id: 1, reactions: [{...thumbs_up, user_id: 8}]})},
        },
        actions: {
            async toggle_reaction() {
                await Promise.resolve();
                throw new Error("network");
            },
        },
    });
    pills(app.container)[0]!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(pills(app.container)).toHaveLength(1);
    app.dispose();
});

it("pops only reactions added while shown", () => {
    const app = render_reactions([{...thumbs_up, user_id: 8}]);
    expect(pills(app.container)[0]!.classList.contains("message-reaction-new")).toBe(false);

    const first_pill = pills(app.container)[0];
    app.update((state) => {
        state.messages[1]!.reactions.push(
            {...thumbs_up, user_id: 11},
            {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji", user_id: 11},
        );
    });
    const [thumbs, tada] = pills(app.container);
    expect(thumbs).toBe(first_pill);
    expect(thumbs!.textContent).toBe("2");
    expect(thumbs!.classList.contains("message-reaction-new")).toBe(false);
    expect(tada!.classList.contains("message-reaction-new")).toBe(true);
    app.dispose();
});
