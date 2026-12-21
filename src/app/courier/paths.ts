/** Screens opened from a tab: they have a back arrow instead of the tab bar and the buttons at the top. */
export const isSubScreen = (path: string) => /^\/courier\/(s|pickups|cash)\/./.test(path) || /^\/courier\/(scan|find|offline)/.test(path);
