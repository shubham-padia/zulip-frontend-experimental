// jsdom has no popover API. This stands in for it: showPopover and
// hidePopover fire beforetoggle and toggle with newState, as a
// browser does, and track :popover-open in a data attribute. jsdom
// treats an element with a popover attribute as hidden, so that
// nothing in it takes focus; an open popover drops the attribute
// until it closes.

function fire(element: HTMLElement, type: string, new_state: string): void {
    const event = new Event(type);
    Object.defineProperty(event, "newState", {value: new_state});
    element.dispatchEvent(event);
}

export function stub_popover_api(): void {
    HTMLElement.prototype.showPopover = function (this: HTMLElement) {
        if (this.dataset["popoverOpen"] === "true") {
            return;
        }
        fire(this, "beforetoggle", "open");
        this.dataset["popoverOpen"] = "true";
        this.dataset["popover"] = this.getAttribute("popover") ?? "";
        this.removeAttribute("popover");
        fire(this, "toggle", "open");
    };
    HTMLElement.prototype.hidePopover = function (this: HTMLElement) {
        if (this.dataset["popoverOpen"] !== "true") {
            return;
        }
        fire(this, "beforetoggle", "closed");
        delete this.dataset["popoverOpen"];
        this.setAttribute("popover", this.dataset["popover"] ?? "");
        delete this.dataset["popover"];
        fire(this, "toggle", "closed");
    };
}

export function is_popover_open(element: Element): boolean {
    return element instanceof HTMLElement && element.dataset["popoverOpen"] === "true";
}
