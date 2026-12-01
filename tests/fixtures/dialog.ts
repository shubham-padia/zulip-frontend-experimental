// jsdom has no modal dialogs. This stands in for showModal and close,
// as a browser does them: the open attribute, and a close event.

export function stub_dialog_api(): void {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
        if (!this.hasAttribute("open")) {
            return;
        }
        this.removeAttribute("open");
        this.dispatchEvent(new Event("close"));
    };
}
