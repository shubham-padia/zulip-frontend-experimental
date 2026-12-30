// The appearance controls of the menus and of a phone's You tab, whose
// code loads after the first screen.

import {deferred_component} from "../deferred_component.tsx";

export const AppearanceControls = deferred_component(
    async () => (await import("./appearance_controls.tsx")).AppearanceControls,
);
