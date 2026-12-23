import {Match, Switch, createSignal, flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {name_initials} from "../../src/user_picture/initials.ts";
import {UserPicture} from "../../src/user_picture/user_picture.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    vi.unstubAllGlobals();
});

function stub_picture(content: string): ReturnType<typeof vi.fn> {
    const fetch_picture = vi.fn().mockResolvedValue(new Response(content));
    vi.stubGlobal("fetch", fetch_picture);
    return fetch_picture;
}

const GENERATED = "\u{89}PNG IHDR gAMA tEXtSoftware\0Jdenticon";

type Shown = {container: HTMLElement; dispose: () => void};

function show_picture(avatar_url: string | null, label?: string): Shown {
    const state = make_app_state();
    state.users[42] = make_user({user_id: 42, full_name: "Alex Kim", avatar_url});
    return render_with_app(
        () => <UserPicture user_id={42} class="picture" {...(label !== undefined && {label})} />,
        {state},
    );
}

async function finish(app: Shown, event: "load" | "error"): Promise<void> {
    app.container.querySelector("img")!.dispatchEvent(new Event(event));
    await vi.waitFor(() => {
        flush();
        expect(app.container.querySelector(".user-picture-unknown")).toBeNull();
    });
}

it("takes the first letters of a name's first and last words", () => {
    const initials = (name: string): string => name_initials(name).join("");
    expect(initials("Alex Kim")).toBe("AK");
    expect(initials("maria del mar ruiz")).toBe("MR");
    expect(initials("Cher")).toBe("C");
    expect(initials("Alex Kim (they)")).toBe("AK");
    expect(initials("“Ace” Ventura")).toBe("AV");
    expect(initials("शिव")).toBe("शि");
    expect(initials("🤖")).toBe("");
    expect(initials("")).toBe("");
});

it("shows initials in place of a picture that the server generated", async () => {
    const fetch_picture = stub_picture(GENERATED);
    const app = show_picture("/user_avatars/2/generated.png");
    // Hidden until it is known what it is.
    expect(app.container.querySelector("img.user-picture-unknown")).not.toBeNull();
    await finish(app, "load");
    expect(app.container.querySelector("img")).toBeNull();
    const initials = app.container.querySelector<HTMLElement>(".picture")!;
    expect(initials.dataset["initials"]).toBe("AK");
    expect(initials.dataset["initial"]).toBe("A");
    expect(initials.getAttribute("aria-hidden")).toBe("true");
    // Not part of the text around it.
    expect(app.container.textContent).toBe("");
    app.dispose();

    // The next one shows them right away.
    const next = show_picture("/user_avatars/2/generated.png", "Alex Kim");
    expect(next.container.querySelector("[role=img]")!.getAttribute("aria-label")).toBe("Alex Kim");
    expect(fetch_picture).toHaveBeenCalledTimes(1);
    next.dispose();
});

it("keeps pictures that people uploaded", async () => {
    stub_picture("\u{89}PNG IHDR pHYs eXIf");
    const app = show_picture("/user_avatars/2/uploaded.png");
    await finish(app, "load");
    expect(app.container.querySelector("img")!.getAttribute("src")).toBe(
        "/user_avatars/2/uploaded.png",
    );
    app.dispose();
});

it("keeps a picture that it can't look into, or that fails to load", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const elsewhere = show_picture("https://bucket.example.com/1.png");
    await finish(elsewhere, "load");
    expect(elsewhere.container.querySelector("img")).not.toBeNull();
    elsewhere.dispose();
    const failed = show_picture("/user_avatars/2/failed.png");
    await finish(failed, "error");
    expect(failed.container.querySelector("img")).not.toBeNull();
    failed.dispose();
});

it("asks Gravatar for people's own pictures only", async () => {
    const fetch_picture = stub_picture("");
    const url = (hash: string): string =>
        `https://secure.gravatar.com/avatar/${hash}?d=identicon&version=1`;
    const with_picture = show_picture(url("aaaa"));
    expect(with_picture.container.querySelector("img")!.src).toBe(
        "https://secure.gravatar.com/avatar/aaaa?d=404&version=1",
    );
    await finish(with_picture, "load");
    expect(with_picture.container.querySelector("img")).not.toBeNull();
    with_picture.dispose();

    const without = show_picture(url("bbbb"));
    await finish(without, "error");
    expect(without.container.querySelector<HTMLElement>(".picture")!.dataset["initials"]).toBe(
        "AK",
    );
    without.dispose();
    expect(fetch_picture).not.toHaveBeenCalled();
});

it.each([
    [404, "AK"],
    [200, undefined],
])("follows a user's address to Gravatar, which answers %s", async (status, initials) => {
    const gravatar_url = "https://secure.gravatar.com/avatar/cccc?d=identicon&version=1";
    const generated = new Response("");
    Object.defineProperty(generated, "url", {value: gravatar_url});
    const fetch_picture = vi
        .fn()
        .mockResolvedValueOnce(generated)
        .mockResolvedValueOnce(new Response("", {status}));
    vi.stubGlobal("fetch", fetch_picture);
    // As for people who are not active, in large organizations.
    const state = make_app_state();
    const user_id = 1000 + status;
    state.users[user_id] = make_user({user_id, full_name: "Alex Kim", avatar_url: null});
    const app = render_with_app(() => <UserPicture user_id={user_id} class="picture" />, {state});
    expect(app.container.querySelector("img")!.getAttribute("src")).toBe(`/avatar/${user_id}`);
    await finish(app, "load");
    expect(app.container.querySelector<HTMLElement>(".picture")!.dataset["initials"]).toBe(
        initials,
    );
    expect(fetch_picture).toHaveBeenLastCalledWith(
        "https://secure.gravatar.com/avatar/cccc?d=404&version=1",
    );
    app.dispose();
});

it("shows the pictures of the server's own bots right away", () => {
    const app = show_picture("/static/images/static_avatars/notification-bot.png");
    expect(app.container.querySelector(".user-picture-unknown")).toBeNull();
    app.dispose();
});

it("shows a new picture when it changes", async () => {
    stub_picture(GENERATED);
    const state = make_app_state();
    state.users[42] = make_user({
        user_id: 42,
        full_name: "Alex Kim",
        avatar_url: "/user_avatars/2/before.png",
    });
    const app = render_with_app(() => <UserPicture user_id={42} class="picture" />, {state});
    await finish(app, "load");
    expect(app.container.querySelector("img")).toBeNull();
    app.update((draft) => {
        draft.users[42]!.avatar_url = "/user_avatars/2/after.png";
    });
    expect(app.container.querySelector("img")!.getAttribute("src")).toBe(
        "/user_avatars/2/after.png",
    );
    app.dispose();
});

it("gives a changed picture its own time to load", () => {
    vi.useFakeTimers();
    const state = make_app_state();
    state.users[42] = make_user({
        user_id: 42,
        full_name: "Alex Kim",
        avatar_url: "/user_avatars/2/slow-before.png",
    });
    const app = render_with_app(() => <UserPicture user_id={42} class="picture" />, {state});
    const initials = (): Element | null => app.container.querySelector(".user-initials");
    vi.advanceTimersByTime(300);
    flush();
    expect(initials()).not.toBeNull();

    app.update((draft) => {
        draft.users[42]!.avatar_url = "/user_avatars/2/slow-after.png";
    });
    expect(initials()).toBeNull();
    vi.advanceTimersByTime(300);
    flush();
    expect(initials()).not.toBeNull();
    app.dispose();
    vi.useRealTimers();
});

it("shows every copy of a picture, whichever loads first", async () => {
    const fetch_picture = stub_picture("\u{89}PNG IHDR pHYs");
    const state = make_app_state();
    state.users[42] = make_user({user_id: 42, avatar_url: "/user_avatars/2/many.png"});
    const app = render_with_app(
        () => (
            <>
                <UserPicture user_id={42} class="picture" />
                <UserPicture user_id={42} class="picture" />
                <UserPicture user_id={42} class="picture" />
            </>
        ),
        {state},
    );
    const [first, second, third] = app.container.querySelectorAll("img");
    const count_unknown = (): number =>
        app.container.querySelectorAll(".user-picture-unknown").length;
    first!.dispatchEvent(new Event("load"));
    second!.dispatchEvent(new Event("load"));
    await vi.waitFor(() => {
        flush();
        expect(count_unknown()).toBe(1);
    });
    third!.dispatchEvent(new Event("load"));
    await vi.waitFor(() => {
        flush();
        expect(count_unknown()).toBe(0);
    });
    expect(fetch_picture).toHaveBeenCalledTimes(1);
    app.dispose();
});

it.each(["load", "error"] as const)(
    "takes a picture's %s event after its person is gone",
    async (event) => {
        const fetch_picture = stub_picture(GENERATED);
        const failures: unknown[] = [];
        const on_failure = (failure: ErrorEvent): void => {
            failures.push(failure.error);
            failure.preventDefault();
        };
        window.addEventListener("error", on_failure);
        const url = `/user_avatars/2/late-${event}.png`;
        const state = make_app_state();
        state.users[42] = make_user({user_id: 42, full_name: "Alex Kim", avatar_url: url});
        const [person, set_person] = createSignal<{user_id: number} | undefined>({user_id: 42});
        const {container, dispose} = render_with_app(
            () => (
                <Switch fallback="A channel">
                    <Match when={person()}>
                        {(info) => <UserPicture user_id={info().user_id} class="picture" />}
                    </Match>
                </Switch>
            ),
            {state},
        );
        const picture = container.querySelector("img")!;
        set_person(undefined);
        flush();
        expect(container.textContent).toBe("A channel");
        picture.dispatchEvent(new Event(event));
        // What it is gets remembered for the next time.
        if (event === "load") {
            await vi.waitFor(() => {
                expect(fetch_picture).toHaveBeenCalledTimes(1);
            });
        }
        expect(failures).toEqual([]);
        window.removeEventListener("error", on_failure);
        dispose();
    },
);

it("shows initials without a color while a picture takes long", async () => {
    stub_picture("\u{89}PNG IHDR pHYs eXIf");
    vi.useFakeTimers();
    const app = show_picture("/user_avatars/2/slow.png");
    vi.advanceTimersByTime(1000);
    flush();
    vi.useRealTimers();
    const pending = app.container.querySelector<HTMLElement>(".picture.user-initials-pending")!;
    expect(pending.dataset["initials"]).toBe("AK");
    expect(pending.className).not.toContain("user-initials-color");
    pending.querySelector("img")!.dispatchEvent(new Event("load"));
    await vi.waitFor(() => {
        flush();
        expect(app.container.querySelector(".user-initials")).toBeNull();
    });
    expect(app.container.querySelector("img.picture")!.getAttribute("src")).toBe(
        "/user_avatars/2/slow.png",
    );
    app.dispose();
});
