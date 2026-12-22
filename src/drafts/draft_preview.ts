// Previews of drafts, rendered by the server. The Zulip web app
// renders drafts with its own Markdown processor; this client has
// none yet, so drafts show as plain text until the server's HTML
// arrives.

// Renders at most this many at once, so that a long drafts list does
// not hit the server's rate limit in one burst.
const max_concurrent_renders = 4;

type Render = (content: string, options?: {channel_id?: number | undefined}) => Promise<string>;

type Renderer = {
    cache: Map<string, Promise<string>>;
    running: number;
    queue: (() => void)[];
};

const renderers = new WeakMap<Render, Renderer>();

// The HTML for a draft's content, from the cache when the same
// content was rendered before in the session for the same channel,
// if any. Rejects when the server could not render it.
export async function render_draft_preview(
    render: Render,
    content: string,
    channel_id?: number,
): Promise<string> {
    const key = `${channel_id ?? ""}:${content}`;
    let renderer = renderers.get(render);
    if (renderer === undefined) {
        renderer = {cache: new Map(), running: 0, queue: []};
        renderers.set(render, renderer);
    }
    const cached = renderer.cache.get(key);
    if (cached !== undefined) {
        return cached;
    }
    const current = renderer;
    const promise = (async () => {
        if (current.running >= max_concurrent_renders) {
            await new Promise<void>((resolve) => {
                current.queue.push(resolve);
            });
        }
        current.running += 1;
        try {
            return await render(content, {channel_id});
        } catch (error) {
            // A failed render may work later.
            current.cache.delete(key);
            throw error;
        } finally {
            current.running -= 1;
            current.queue.shift()?.();
        }
    })();
    current.cache.set(key, promise);
    return promise;
}
