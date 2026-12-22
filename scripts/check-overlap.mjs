/**
 * The layout check of docs/phase3-plan.md section 6, for one page as it stands: nothing overlaps, nothing is cut off,
 * the page doesn't scroll sideways, everything can be scrolled to, no control's middle is covered, no text is under
 * 14px, and controls are the size and distance apart that the button-size setting asks for.
 *
 * Use it from any Playwright script or spec: `const problems = await findLayoutProblems(page)`, after putting the page
 * in the state and at the size to check. It reads `--size-target` (or `--mc-size-target`) and `--size-gap` (or
 * `--mc-size-gap`) from the page's root. It returns a list of sentences; empty means it passed. It scrolls the page.
 *
 * The exceptions, all of them:
 * 1. While a modal <dialog> is open, only what is inside it is checked: a dialog or menu is meant to cover the page,
 *    and nothing under it can be pressed or read until it closes.
 * 2. Text for screen readers only (a box of 1px that clips it) isn't visible, so it isn't checked.
 * 3. An element with data-ellipsis-ok="why" may end its text in an ellipsis; the reason is the value.
 * 4. The parts of a joined group (.seg, a segmented control) touch each other: docs/design-system.md section 5 counts
 *    them as one control. Each part must still be a full target.
 */
export async function findLayoutProblems(page) {
  return page.evaluate(inPage);
}

function inPage() {
  const problems = [];
  const root = document.documentElement;
  const dialog = [...document.querySelectorAll("dialog[open]")].pop() ?? null;
  const scope = dialog ?? document.body;
  scrollTo(0, 0);
  if (dialog) dialog.scrollTop = 0;

  const name = (el) => {
    const text = (el.getAttribute("aria-label") || el.textContent || el.value || "").trim().replace(/\s+/g, " ");
    const cls =
      typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).join(".") : "";
    return `<${el.tagName.toLowerCase()}${cls}> "${text.slice(0, 40)}"`;
  };
  const screenReaderOnly = (el) => {
    for (let a = el; a && a !== document.body; a = a.parentElement)
      if (getComputedStyle(a).position === "absolute" && a.offsetWidth <= 1 && a.offsetHeight <= 1) return true;
    return false;
  };
  const visible = (el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !screenReaderOnly(el);
  const px = (rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
  const cut = (a, b) => ({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  });
  const beyond = (r, box) => ({
    x: r.left < box.left - 1 || r.right > box.right + 1,
    y: r.top < box.top - 1 || r.bottom > box.bottom + 1,
  });

  /** The part of a box that is on show, given the ancestors that scroll or clip it; faults for what is lost. */
  function onShow(el, rect, what) {
    let shown = rect;
    const scrolls = { x: false, y: false };
    for (let a = el.parentElement; a && a !== document.body && a !== root; a = a.parentElement) {
      const s = getComputedStyle(a);
      const clipsX = s.overflowX !== "visible";
      const clipsY = s.overflowY !== "visible";
      if (!clipsX && !clipsY) continue;
      const box = a.getBoundingClientRect();
      const out = beyond(shown, box);
      const hardX = s.overflowX === "hidden" || s.overflowX === "clip";
      const hardY = s.overflowY === "hidden" || s.overflowY === "clip";
      if (((out.x && hardX && !scrolls.x) || (out.y && hardY && !scrolls.y)) && !a.dataset.ellipsisOk)
        problems.push(`cut off: ${what} by ${name(a)}`);
      if (s.overflowX === "auto" || s.overflowX === "scroll") scrolls.x = true;
      if (s.overflowY === "auto" || s.overflowY === "scroll") scrolls.y = true;
      shown = cut(shown, {
        left: clipsX ? box.left : -Infinity,
        right: clipsX ? box.right : Infinity,
        top: clipsY ? box.top : -Infinity,
        bottom: clipsY ? box.bottom : Infinity,
      });
    }
    if (!dialog) {
      if (!scrolls.x && (rect.left < -1 || rect.right > innerWidth + 1))
        problems.push(`off the side of the screen: ${what}`);
      if (!scrolls.y && (rect.top < -1 || rect.bottom > root.scrollHeight + 1)) problems.push(`out of reach: ${what}`);
    }
    return shown.right - shown.left > 0.5 && shown.bottom - shown.top > 0.5 ? shown : null;
  }

  const items = [];
  const CONTROLS = "button, input, textarea, select, a[href], summary, [role=button], [role=slider]";

  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.textContent.trim() || el.closest("textarea, script, style, option, svg") || !visible(el)) continue;
    if (parseFloat(getComputedStyle(el).fontSize) < 13.9) problems.push(`text under 14px: ${name(el)}`);
    const range = document.createRange();
    range.selectNodeContents(node);
    const control = el.closest(CONTROLS);
    for (const rect of range.getClientRects()) {
      if (rect.width < 1) continue;
      const what = `text "${node.textContent.trim().slice(0, 40)}"`;
      if (control) {
        const out = beyond(rect, control.getBoundingClientRect());
        if (out.x || out.y) problems.push(`spills out of its control: ${what}`);
      }
      const shown = onShow(el, px(rect), what);
      if (shown) items.push({ kind: "text", el, node, rect: shown, what });
    }
  }
  for (const el of scope.querySelectorAll(`${CONTROLS}, svg`)) {
    if (!visible(el) || el.parentElement.closest("svg")) continue;
    const kind = el.matches(CONTROLS) ? "control" : "picture";
    const rect = el.getBoundingClientRect();
    const what = `${kind} ${name(el)}`;
    if (!rect.width || !rect.height) continue;
    const shown = onShow(el, px(rect), what);
    if (shown) items.push({ kind, el, rect: shown, what });
  }

  // Overlaps. A control's own words and pictures are inside it, which is fine.
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const w = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const h = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (w <= 1 || h <= 1) continue;
      if (a.kind === "text" && b.kind === "text" && a.node === b.node) continue;
      if (a.kind === "control" && a.el.contains(b.el)) continue;
      if (b.kind === "control" && b.el.contains(a.el)) continue;
      problems.push(`overlap: ${a.what} and ${b.what}`);
    }
  }

  // Text that doesn't fit: ellipses, fields and boxes holding more than they show.
  for (const el of scope.querySelectorAll("*")) {
    if (el.closest("svg") || !visible(el)) continue;
    const s = getComputedStyle(el);
    if (s.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1 && !el.dataset.ellipsisOk)
      problems.push(`ellipsized: ${name(el)}`);
    if (el.tagName === "TEXTAREA") {
      if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 1)
        problems.push(`field cuts its text: ${name(el)}`);
    } else if (el.tagName === "INPUT" && !["checkbox", "radio", "range"].includes(el.type)) {
      const canvas = document.createElement("canvas").getContext("2d");
      canvas.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      // A date field also holds the browser's own calendar button.
      const needs =
        el.type === "date"
          ? canvas.measureText("00/00/0000").width + parseFloat(s.fontSize) * 1.5
          : canvas.measureText(el.value || el.placeholder).width;
      if (needs > room + 1) problems.push(`field cuts its text: <input> "${el.value}" needs ${Math.round(needs)}px`);
    } else if (el.matches("button") && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
      problems.push(`button holds more than it shows: ${name(el)}`);
    }
  }

  // Sideways scrolling.
  if (root.scrollWidth > innerWidth + 1)
    problems.push(`the page scrolls sideways (${root.scrollWidth} > ${innerWidth})`);
  if (dialog) {
    if (dialog.scrollWidth > dialog.clientWidth + 1) problems.push("the dialog scrolls sideways");
    const r = dialog.getBoundingClientRect();
    if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
      problems.push("the dialog goes off the screen");
  }

  // Size and space, for the button-size setting.
  const rootStyle = getComputedStyle(root);
  const size = (names) => {
    const value = names.map((n) => rootStyle.getPropertyValue(n).trim()).find(Boolean) ?? "";
    return value.endsWith("rem") ? parseFloat(value) * parseFloat(rootStyle.fontSize) : parseFloat(value) || 0;
  };
  const target = size(["--size-target", "--mc-size-target"]);
  const gap = size(["--size-gap", "--mc-size-gap"]);
  const targets = items
    .filter((i) => i.kind === "control")
    .map((i) => {
      const label = i.el.matches("input[type=checkbox], input[type=radio]") ? i.el.closest("label") : null;
      const el = label ?? i.el;
      return { el, rect: el.getBoundingClientRect(), what: name(el) };
    });
  for (const t of targets)
    if (t.rect.width < target - 0.5 || t.rect.height < target - 0.5)
      problems.push(`too small (${Math.round(t.rect.width)}×${Math.round(t.rect.height)} < ${target}): ${t.what}`);
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i];
      const b = targets[j];
      const group = a.el.closest(".seg");
      if (group && group === b.el.closest(".seg")) continue;
      const dx = Math.max(a.rect.left, b.rect.left) - Math.min(a.rect.right, b.rect.right);
      const dy = Math.max(a.rect.top, b.rect.top) - Math.min(a.rect.bottom, b.rect.bottom);
      const apart = Math.max(dx, dy);
      if (apart < gap - 0.5 && apart >= -1)
        problems.push(`too close (${apart.toFixed(1)} < ${gap}px): ${a.what} and ${b.what}`);
    }
  }

  // Covered controls: what is at a control's middle, once it is scrolled to.
  for (const item of items.filter((i) => i.kind === "control")) {
    const el = item.el;
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit) problems.push(`out of reach: ${item.what}`);
    else if (!(el.contains(hit) || hit.closest("label")?.control === el))
      problems.push(`covered: ${item.what} by ${name(hit)}`);
  }
  scrollTo(0, 0);
  if (dialog) dialog.scrollTop = 0;
  return [...new Set(problems)];
}
