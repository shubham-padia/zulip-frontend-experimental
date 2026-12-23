type ScrollPlace = {element: Element; top: number; left: number};

function scroll_places(inside: Element): ScrollPlace[] {
    const places: ScrollPlace[] = [];
    let element: Element | null = inside;
    while (element !== null) {
        places.push({element, top: element.scrollTop, left: element.scrollLeft});
        element = element.parentElement;
    }
    return places;
}

// Chrome's moveBefore, with which Solid reorders lists, scrolls to the
// focused element when it moves one. A list would then jump back to
// the row that the user clicked last, such as when a new message moves
// that row up while the user looks at another part of the list. What
// scrolls stays in its place instead.
export function install_steady_moves(page: Window & typeof globalThis): void {
    const {prototype} = page.Element;
    // Not in every browser yet.
    if (!("moveBefore" in prototype)) {
        return;
    }
    // eslint-disable-next-line @typescript-eslint/unbound-method -- Called on the parent.
    prototype.moveBefore = new Proxy(prototype.moveBefore, {
        apply(move_before, parent: Element, args: [Node, Node | null]): void {
            const places = args[0].contains(page.document.activeElement)
                ? scroll_places(parent)
                : [];
            Reflect.apply(move_before, parent, args);
            for (const {element, top, left} of places) {
                if (element.scrollTop !== top || element.scrollLeft !== left) {
                    element.scrollTo({top, left, behavior: "instant"});
                }
            }
        },
    });
}
