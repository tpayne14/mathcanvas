/** The id of a tab in `Tabs` with this `idPrefix`. */
export const tabId = (idPrefix: string, value: string) => `${idPrefix}-tab-${value}`;
/** The id the tab's panel must have, so `aria-controls` finds it. */
export const tabPanelId = (idPrefix: string, value: string) => `${idPrefix}-panel-${value}`;
