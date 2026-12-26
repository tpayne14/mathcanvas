/** For when what had the focus is gone (a row removed): the heading takes it, once the dialog has closed. */
export const focusHeading = () => requestAnimationFrame(() => document.querySelector("h1")?.focus());

/** The same, only if nothing has the focus: someone who has already moved on to another control keeps it. */
export const focusHeadingIfLost = () =>
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) document.querySelector("h1")?.focus();
  });
