// The appearance controls of the personal menu, and of a spectator's
// main menu, whose code loads after the first screen.

import {deferred_component} from "../deferred_component.tsx";

export const AppearanceControls = deferred_component(
    async () => (await import("./appearance_controls.tsx")).AppearanceControls,
);

// The same controls on the page of a phone's You tab.
export const PhoneAppearanceControls = deferred_component(
    async () => (await import("./phone_appearance_controls.tsx")).PhoneAppearanceControls,
);
