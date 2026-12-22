// The page's script runs without waiting for the page, so that its
// first requests go out at once. What it shows has to wait: for the
// page's own elements, and for its styles, which the app measures by.

export async function page_ready(): Promise<void> {
    if (document.readyState === "loading") {
        await new Promise((resolve) => {
            document.addEventListener("DOMContentLoaded", resolve, {once: true});
        });
    }
    const loading = [
        ...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
    ].filter((link) => link.sheet === null);
    await Promise.all(
        loading.map(
            async (link) =>
                new Promise((resolve) => {
                    link.addEventListener("load", resolve, {once: true});
                    link.addEventListener("error", resolve, {once: true});
                }),
        ),
    );
}
