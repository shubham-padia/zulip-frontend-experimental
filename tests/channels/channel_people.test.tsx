import {createSignal, flush} from "solid-js";
import {expect, it, vi} from "vitest";

import {ChannelPeople} from "../../src/channels/channel_people.tsx";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

it("loads the people once the user may see who is in the channel", () => {
    const load_channel_subscribers = vi.fn().mockResolvedValue(undefined);
    const channel = make_channel_info({stream_id: 9, subscriber_count: 1});
    const [list_url, set_list_url] = createSignal<string>();
    const app = render_with_app(
        () => <ChannelPeople channel={channel} list_url={list_url()} on_open={vi.fn()} />,
        {actions: {load_channel_subscribers}},
    );
    expect(app.container.textContent).toBe("1 subscriber");
    expect(app.container.querySelector("a")).toBeNull();
    expect(load_channel_subscribers).not.toHaveBeenCalled();

    set_list_url("#channels/9/Denmark/subscribers");
    flush();
    expect(app.container.querySelector("a")!.getAttribute("href")).toBe(
        "#channels/9/Denmark/subscribers",
    );
    expect(load_channel_subscribers).toHaveBeenCalledExactlyOnceWith(9);
    app.dispose();
});
