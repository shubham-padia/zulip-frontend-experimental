// Finds an element by the name screen readers say, where it is made
// of several elements' texts, such as "Remove" and a person's name.

function accessible_name(element: Element): string {
    const ids = element.getAttribute("aria-labelledby");
    if (ids === null) {
        return element.getAttribute("aria-label") ?? "";
    }
    return ids
        .split(" ")
        .map((id) => {
            const part = element.ownerDocument.querySelector(`#${CSS.escape(id)}`);
            return part?.getAttribute("aria-label") ?? part?.textContent.trim() ?? "";
        })
        .join(" ");
}

export function find_by_name(container: ParentNode, name: string): HTMLElement {
    for (const element of container.querySelectorAll<HTMLElement>(
        "[aria-label], [aria-labelledby]",
    )) {
        if (accessible_name(element) === name) {
            return element;
        }
    }
    throw new Error(`Nothing is named ${name}`);
}
