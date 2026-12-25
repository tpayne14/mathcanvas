/**
 * The layout check of docs/phase3-plan.md section 6, for one page as it stands: nothing overlaps, nothing is cut off,
 * the page doesn't scroll sideways, everything can be scrolled to, no control's middle is covered, no text is under
 * 14px, and controls are the size and distance apart that the button-size setting asks for.
 *
 * Use it from any Playwright script or spec: `const problems = await findLayoutProblems(page)`, after putting the page
 * in the state and at the size to check. It reads `--size-target` (or `--mc-size-target`) and `--size-gap` (or
 * `--mc-size-gap`) from the page's root. It returns a list of sentences; empty means it passed. It scrolls the page.
 *
 * A canvas (an element with data-canvas-world, holding objects with data-canvas-object) is reached by panning, so what
 * is on it may lie off screen or under the floating chrome. For it the check is: moved to by focus, each object shows
 * whole and uncovered (its start, when it is larger than the room there is), and so does each control inside it.
 *
 * The exceptions, all of them:
 * 1. While a modal <dialog> is open, only what is inside it is checked: a dialog or menu is meant to cover the page,
 *    and nothing under it can be pressed or read until it closes.
 * 2. Text for screen readers only (a box of 1px that clips it) isn't visible, so it isn't checked.
 * 3. An element with data-ellipsis-ok="why" may end its text in an ellipsis; the reason is the value.
 * 4. The parts of a joined group (.seg, a segmented control) touch each other: docs/design-system.md section 5 counts
 *    them as one control. Each part must still be a full target.
 * 5. What floats over a canvas may cover what is on the canvas (not the object that has the focus, above).
 * 6. Ink (data-ink: a pen mark) is drawn on the work it marks, and may lie across it.
 * 7. data-not-product (the prototype's own strip) isn't sized by the button-size setting; it keeps 37px and more.
 * 8. A skip link (.skip-link) waits off the screen until it has the focus, so it isn't checked.
 * 9. The app's own board (.mc-board) is the drawing surface under everything: what is on it is panned to, and its
 *    layers aren't pictures on top of one another. The chrome over it is checked.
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
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    !screenReaderOnly(el) &&
    !el.closest(".skip-link, .mc-board");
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
    // Text ended with an ellipsis that says why (exception 3) isn't off the screen for what the ellipsis drops.
    let trimmed = false;
    const scrolls = { x: false, y: false };
    // A line that ends in an ellipsis clips its own words.
    const first = el.dataset.ellipsisOk ? el : el.parentElement;
    for (let a = first; a && a !== document.body && a !== root; a = a.parentElement) {
      // What is on the canvas is panned to; the canvas's edge isn't a cut (the focus check below holds it to that).
      if (a.matches("[data-canvas-world]")) return rect;
      const s = getComputedStyle(a);
      const clipsX = s.overflowX !== "visible";
      const clipsY = s.overflowY !== "visible";
      if (!clipsX && !clipsY) continue;
      const box = a.getBoundingClientRect();
      const out = beyond(shown, box);
      if (a.dataset.ellipsisOk) trimmed = true;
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
    if (trimmed) rect = shown;
    if (!dialog) {
      if (!scrolls.x && (rect.left < -1 || rect.right > innerWidth + 1))
        problems.push(`off the side of the screen: ${what}`);
      if (!scrolls.y && (rect.top < -1 || rect.bottom > root.scrollHeight + 1)) problems.push(`out of reach: ${what}`);
    }
    return shown.right - shown.left > 0.5 && shown.bottom - shown.top > 0.5 ? shown : null;
  }

  const items = [];
  const world = (el) => !!el.closest("[data-canvas-world]");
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
    if (!visible(el) || el.parentElement.closest("svg") || el.matches("[data-ink]")) continue;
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
      if (w <= 1 || h <= 1 || world(a.el) !== world(b.el)) continue;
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
  const least = (t) => (t.el.closest("[data-not-product]") ? Math.min(target, 37) : target);
  for (const t of targets)
    if (t.rect.width < least(t) - 0.5 || t.rect.height < least(t) - 0.5)
      problems.push(`too small (${Math.round(t.rect.width)}×${Math.round(t.rect.height)} < ${target}): ${t.what}`);
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i];
      const b = targets[j];
      const group = a.el.closest(".seg");
      if (group && group === b.el.closest(".seg")) continue;
      if (world(a.el) !== world(b.el) || a.el.closest("[data-not-product]") || b.el.closest("[data-not-product]"))
        continue;
      const dx = Math.max(a.rect.left, b.rect.left) - Math.min(a.rect.right, b.rect.right);
      const dy = Math.max(a.rect.top, b.rect.top) - Math.min(a.rect.bottom, b.rect.bottom);
      const apart = Math.max(dx, dy);
      if (apart < gap - 0.5 && apart >= -1)
        problems.push(`too close (${apart.toFixed(1)} < ${gap}px): ${a.what} and ${b.what}`);
    }
  }

  // Covered controls: what is at a control's middle, once it is scrolled to.
  for (const item of items.filter((i) => i.kind === "control" && !world(i.el))) {
    const el = item.el;
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit) problems.push(`out of reach: ${item.what}`);
    else if (!(el.contains(hit) || hit.closest("label")?.control === el))
      problems.push(`covered: ${item.what} by ${name(hit)}`);
  }
  // The canvas: move to each object, and to each control in it, by focus, as the keyboard does.
  if (!dialog)
    for (const object of document.querySelectorAll("[data-canvas-object]")) {
      if (!visible(object)) continue;
      const stops = [object, ...[...object.querySelectorAll(CONTROLS)].filter(visible)];
      for (const stop of stops) {
        // Inert (a paused screen): it can't be moved to, and nothing on it can be pressed.
        if (object.inert) break;
        stop.blur();
        stop.focus({ preventScroll: true });
        const canvas = object.closest("[data-canvas-world]").parentElement.getBoundingClientRect();
        const r = stop.getBoundingClientRect();
        const what = stop === object ? `object ${name(object)}` : `control ${name(stop)} on the canvas`;
        // The room between what floats over this part of the canvas. The selection's own bar doesn't count as taking
        // room: it must get out of the way of what has the focus.
        let top = canvas.top + 8;
        let bottom = canvas.bottom - 8;
        for (const chrome of object.closest("[data-canvas-world]").parentElement.querySelectorAll("[data-chrome]")) {
          if (chrome.matches("[data-selection-bar]") || !visible(chrome)) continue;
          const c = chrome.getBoundingClientRect();
          if (c.right < r.left || c.left > Math.max(r.right, r.left + 48)) continue;
          if (c.top + c.bottom < canvas.top + canvas.bottom) top = Math.max(top, c.bottom);
          else bottom = Math.min(bottom, c.top);
        }
        const large = r.width > canvas.width * 0.75 || r.height > bottom - top - 2 * Math.max(8, gap);
        if (r.left < canvas.left - 1 || r.top < canvas.top - 1) problems.push(`not brought into view: ${what}`);
        if (!large && (r.right > canvas.right + 1 || r.bottom > canvas.bottom + 1))
          problems.push(`not whole in view: ${what}`);
        // Sample points across it; a large one is held to its start.
        const right = large ? Math.min(r.right, r.left + 48) : r.right;
        const end = large ? Math.min(r.bottom, r.top + 48) : r.bottom;
        let hidden = null;
        for (const fx of [0, 0.25, 0.5, 0.75, 1])
          for (const fy of [0, 0.25, 0.5, 0.75, 1]) {
            const x = r.left + 12 + fx * Math.max(0, right - r.left - 24);
            const y = r.top + 12 + fy * Math.max(0, end - r.top - 24);
            const hit = document.elementFromPoint(x, y);
            if (hit && !object.contains(hit)) hidden = hit;
          }
        if (hidden) problems.push(`covered on the canvas: ${what} by ${name(hidden)}`);
      }
    }
  scrollTo(0, 0);
  if (dialog) dialog.scrollTop = 0;
  return [...new Set(problems)];
}
