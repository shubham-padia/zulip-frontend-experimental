import {createRoot, createStore, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import type {EmojiDict} from "../../src/emoji/emoji_data.ts";
import {EmojiGlyph} from "../../src/emoji/emoji_glyph.tsx";
import {
    get_loaded_server_emoji_data,
    load_server_emoji_data,
    use_emoji_data,
} from "../../src/emoji/use_emoji_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_realm_emoji, server_emoji_data} from "../fixtures/emoji_data.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

describe("load_server_emoji_data", () => {
    it("fetches each URL once, and again after a failure", async () => {
        const fetch_mock = stub_fetch_sequence([new Error("offline"), [200, server_emoji_data]]);
        await expect(load_server_emoji_data("/once.json")).rejects.toThrow("offline");
        expect(get_loaded_server_emoji_data("/once.json")).toBeUndefined();
        await expect(load_server_emoji_data("/once.json")).resolves.toEqual(server_emoji_data);
        expect(get_loaded_server_emoji_data("/once.json")).toEqual(server_emoji_data);
        await load_server_emoji_data("/once.json");
        expect(fetch_mock).toHaveBeenCalledTimes(2);
    });
});

describe("use_emoji_data", () => {
    it("builds the emoji data once loaded, and follows custom emoji", async () => {
        stub_fetch_sequence([[200, server_emoji_data]]);
        const [state, set_state] = createStore<AppState>(
            make_app_state({
                realm: {...make_app_state().realm, server_emoji_data_url: "/follow.json"},
            }),
        );
        const {data, dispose} = createRoot((dispose) => ({data: use_emoji_data(state), dispose}));
        flush();
        expect(data()).toBeUndefined();
        await settle();
        expect(data()?.emojis_by_name.get("tada")?.emoji_code).toBe("1f389");
        set_state((draft) => {
            draft.realm_emoji["5"] = make_realm_emoji({id: "5", name: "tada"});
        });
        flush();
        expect(data()?.emojis_by_name.get("tada")?.emoji_code).toBe("5");
        dispose();
    });

    it("stays empty when the data does not load, or loads too late", async () => {
        stub_fetch_sequence([
            [500, {}],
            [200, server_emoji_data],
        ]);
        const failed = createRoot(() =>
            use_emoji_data(
                make_app_state({
                    realm: {...make_app_state().realm, server_emoji_data_url: "/fail.json"},
                }),
            ),
        );
        await settle();
        expect(failed()).toBeUndefined();
        const late = createRoot((dispose) => {
            const data = use_emoji_data(
                make_app_state({
                    realm: {...make_app_state().realm, server_emoji_data_url: "/late.json"},
                }),
            );
            flush();
            dispose();
            return data;
        });
        await settle();
        expect(late()).toBeUndefined();
    });
});

describe("EmojiGlyph", () => {
    const unicode: EmojiDict = {
        is_realm_emoji: false,
        name: "octopus",
        aliases: ["octopus"],
        emoji_code: "1f419",
    };

    it("shows Unicode emoji as text, or by name with the text emoji set", () => {
        const app = render_with_app(() => <EmojiGlyph emoji={unicode} class="extra" />);
        const glyph = app.container.querySelector(".emoji-glyph")!;
        expect(glyph.textContent).toBe("🐙");
        expect(glyph.classList.contains("extra")).toBe(true);
        app.update((draft) => {
            draft.user_settings.emojiset = "text";
        });
        expect(app.container.querySelector(".emoji-glyph-text")?.textContent).toBe(":octopus:");
        app.dispose();
    });

    it("shows custom emoji as images", () => {
        const app = render_with_app(() => (
            <EmojiGlyph
                emoji={{
                    is_realm_emoji: true,
                    name: "green_tick",
                    aliases: ["green_tick"],
                    emoji_code: "1",
                    reaction_type: "realm_emoji",
                    url: "/user_avatars/2/emoji/images/1.png",
                    still_url: null,
                }}
            />
        ));
        const image = app.container.querySelector<HTMLImageElement>(".emoji-glyph-image")!;
        expect(image.getAttribute("src")).toBe("/user_avatars/2/emoji/images/1.png");
        expect(image.alt).toBe("");
        app.dispose();
    });
});
