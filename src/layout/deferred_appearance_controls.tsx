// The appearance controls of the personal menu, and of a spectator's
// main menu, whose code loads after the first screen.

import {deferred_component} from "../deferred_component.tsx";

export const AppearanceControls = deferred_component(
    async () => (await import("./appearance_controls.tsx")).AppearanceControls,
);
