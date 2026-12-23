import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {LargeAvatar, medium_avatar_url_for_person} from "../../src/user_profile/large_avatar.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    vi.unstubAllGlobals();
});

it("asks the server, or Gravatar, for a larger avatar", () => {
    const url = (avatar_url: string | null): string =>
        medium_avatar_url_for_person(make_user({user_id: 8, avatar_url, avatar_version: 3}));
    expect(url(null)).toBe("/avatar/8/medium?version=3");
    expect(url("/user_avatars/2/hamlet.png")).toBe("/avatar/8/medium?version=3");
    expect(url("https://secure.gravatar.com/avatar/1234?d=identicon")).toBe(
        "https://secure.gravatar.com/avatar/1234?d=identicon&s=500",
    );
});

it("shows the small avatar until the larger one has loaded", () => {
    const images: EventTarget[] = [];
    vi.stubGlobal(
        "Image",
        class extends EventTarget {
            src = "";
            constructor() {
                super();
                images.push(this);
            }
        },
    );
    const state = make_app_state();
    state.users[8]!.avatar_url = "/hamlet.png";
    const app = render_with_app(() => <LargeAvatar user={state.users[8]!} class="avatar" />, {
        state,
    });
    const image = app.container.querySelector("img")!;
    expect(image.getAttribute("src")).toBe("/hamlet.png");
    images[0]!.dispatchEvent(new Event("load"));
    flush();
    expect(image.getAttribute("src")).toBe("/avatar/8/medium?version=1");
    app.dispose();
});
