// Calendar arithmetic, in the browser's time zone.

export const DAY_MS = 24 * 60 * 60 * 1000;

function start_of_day(date: Date): number {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// How many calendar days `earlier` is before `later`: 0 for the
// same day, 1 for the day before, and so on.
export function calendar_days_between(earlier: Date, later: Date): number {
    // Rounding absorbs the hour lost or gained at daylight saving
    // changes.
    return Math.round((start_of_day(later) - start_of_day(earlier)) / DAY_MS);
}
