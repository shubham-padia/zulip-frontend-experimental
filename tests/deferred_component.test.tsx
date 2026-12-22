import type {JSX} from "@solidjs/web";
import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {deferred_component} from "../src/deferred_component.tsx";

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

function Greeting(props: {name: string}): JSX.Element {
    return <p>Hello, {props.name}</p>;
}

function mount(Component: typeof Greeting): {container: HTMLElement; dispose: () => void} {
    const container = document.createElement("div");
    document.body.append(container);
    const dispose = render(() => <Component name="Iago" />, container);
    flush();
    return {container, dispose};
}

async function pass(milliseconds: number): Promise<void> {
    await vi.advanceTimersByTimeAsync(milliseconds);
    flush();
}

it("draws the component once its code arrives, and at once after that", async () => {
    const load = vi.fn<() => Promise<typeof Greeting>>().mockResolvedValue(Greeting);
    const Deferred = deferred_component(load);
    expect(load).not.toHaveBeenCalled();

    const first = mount(Deferred);
    expect(first.container.textContent).toBe("");
    await pass(0);
    expect(first.container.textContent).toBe("Hello, Iago");
    first.dispose();

    const second = mount(Deferred);
    expect(second.container.textContent).toBe("Hello, Iago");
    second.dispose();
    expect(load).toHaveBeenCalledTimes(1);
});

it("tries a failed load again, waiting longer each time", async () => {
    const load = vi
        .fn<() => Promise<typeof Greeting>>()
        .mockResolvedValue(Greeting)
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const {container, dispose} = mount(deferred_component(load));
    await pass(0);
    expect(load).toHaveBeenCalledTimes(1);
    await pass(1000);
    expect(load).toHaveBeenCalledTimes(2);
    await pass(1000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(container.textContent).toBe("");
    await pass(1000);
    expect(container.textContent).toBe("Hello, Iago");
    dispose();
});
