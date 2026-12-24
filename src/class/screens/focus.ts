/** For when what had the focus is gone (a row removed): the heading takes it, once the dialog has closed. */
export const focusHeading = () => requestAnimationFrame(() => document.querySelector("h1")?.focus());
