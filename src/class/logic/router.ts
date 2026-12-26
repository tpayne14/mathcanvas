/** The class area's addresses, and moving between them with the History API. No router package. */
import { SIGN_IN_REFUSALS, type SignInRefusal } from "../../../shared/auth";
import { mayLeave, unsaved } from "./leave";

export type Route =
  | { name: "classes" }
  /** What the Class button opens for someone without a license. */
  | { name: "license" }
  /** What a school administrator reads before approving a pilot. */
  | { name: "about-for-schools" }
  /** In the demo class, a screen it doesn't have. */
  | { name: "not-in-demo" }
  | { name: "new-class" }
  | { name: "approval"; organizationId: string }
  | { name: "approval-document" }
  | { name: "students"; classId: string }
  | { name: "add-students"; classId: string }
  | { name: "people"; classId: string }
  | { name: "joining"; classId: string }
  | { name: "class-settings"; classId: string }
  | { name: "access-log"; classId: string }
  | { name: "delete-account" }
  /** The app's owner: every organization's licenses. */
  | { name: "licenses" }
  | { name: "school"; organizationId: string }
  | { name: "invitations" }
  | { name: "join" }
  | { name: "student-work"; workId: string }
  | { name: "boards" }
  | { name: "board"; boardId: string }
  | { name: "assignments" }
  /** Where a share link leads; its token is after the `#`. */
  | { name: "shared-copy" }
  | { name: "assignment"; assignmentId: string }
  | { name: "assignment-form"; assignmentId: string }
  | { name: "assignment-settings"; assignmentId: string }
  | { name: "assignment-give"; assignmentId: string }
  | { name: "work"; classId: string }
  | { name: "marking"; classId: string; workId: string }
  | { name: "work-board"; classId: string; workId: string }
  | { name: "work-replay"; classId: string; workId: string }
  | { name: "live"; classId: string }
  | { name: "goals"; classId: string }
  | { name: "goal"; classId: string; studentId: string; goalId: string }
  | { name: "report"; classId: string; studentId: string; goalId: string }
  /** One student's board, opened to help from the live screens. */
  | { name: "live-board"; classId: string; workId: string }
  | { name: "not-found" };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
/** First words under /class that are never a class's id. */
const RESERVED = [
  "new",
  "invite",
  "approval",
  "school",
  "boards",
  "board",
  "assignments",
  "assignment",
  "copy",
  "license",
  "about-for-schools",
  "demo",
  "account",
  "licenses",
];
const CLASS_PAGES = {
  "": "students",
  add: "add-students",
  people: "people",
  joining: "joining",
  settings: "class-settings",
  work: "work",
  live: "live",
  goals: "goals",
  "access-log": "access-log",
} as const;

const WORK_PAGES = { board: "work-board", replay: "work-replay" } as const;

const ASSIGNMENT_PAGES = {
  "": "assignment",
  form: "assignment-form",
  settings: "assignment-settings",
  give: "assignment-give",
} as const;

/** The demo class (logic/demo) is the class area's screens under this address, with a made-up class behind them. */
const DEMO = /^\/class\/demo(?=\/|$)/;

export const inDemo = (pathname = typeof window === "undefined" ? "" : window.location.pathname) => DEMO.test(pathname);

/** The screens the demo class has; a whole board (and what belongs to a signed-in teacher) isn't part of it. */
const DEMO_SCREENS = new Set<Route["name"]>([
  "classes",
  "students",
  "add-students",
  "people",
  "joining",
  "class-settings",
  "work",
  "live",
  "goals",
  "goal",
  "report",
  "marking",
  "approval-document",
  "not-found",
]);

export function parsePath(pathname: string): Route {
  if (!inDemo(pathname)) return parse(pathname);
  const route = parse(pathname.replace(DEMO, "/class"));
  return DEMO_SCREENS.has(route.name) ? route : { name: "not-in-demo" };
}

function parse(pathname: string): Route {
  const [area, first, second, extra] = pathname.split("/").slice(1);
  const rest = pathname.split("/").slice(2).filter(Boolean);
  if (area === "join" && rest.length === 0) return { name: "join" };
  // /join/work/:id, a student's piece of work: only that address, nothing deeper.
  if (area === "join" && first === "work" && second && ID.test(second) && rest.length === 2)
    return { name: "student-work", workId: second };
  // /class/assignment/:id and the pages of one assignment.
  if (area === "class" && first === "assignment") {
    const page = extra ?? "";
    return second && ID.test(second) && pathname.split("/").length <= 5 && Object.hasOwn(ASSIGNMENT_PAGES, page)
      ? { name: ASSIGNMENT_PAGES[page as keyof typeof ASSIGNMENT_PAGES], assignmentId: second }
      : { name: "not-found" };
  }
  // /class/:classId/work/:workId, one student's work being marked; under it /board, their board with the marks, and
  // /replay, their board change by change.
  const under = rest.length === 4 && Object.hasOwn(WORK_PAGES, rest[3]!) ? rest[3] : undefined;
  if (area === "class" && first && second === "work" && extra && (rest.length === 3 || under)) {
    if (!ID.test(first) || !ID.test(extra) || RESERVED.includes(first)) return { name: "not-found" };
    return { name: under ? WORK_PAGES[under as keyof typeof WORK_PAGES] : "marking", classId: first, workId: extra };
  }
  // /class/:classId/live/:workId, one student's board opened to help.
  if (area === "class" && first && second === "live" && extra && rest.length === 3) {
    if (!ID.test(first) || !ID.test(extra) || RESERVED.includes(first)) return { name: "not-found" };
    return { name: "live-board", classId: first, workId: extra };
  }
  // /class/:classId/goals/:studentId/:goalId, one goal of a student; under it /report, the report builder.
  if (area === "class" && first && second === "goals" && extra && (rest.length === 4 || rest[4] === "report")) {
    const goalId = rest[3];
    if (
      !goalId ||
      rest.length > 5 ||
      ![first, extra, goalId].every((part) => ID.test(part)) ||
      RESERVED.includes(first)
    )
      return { name: "not-found" };
    return { name: rest.length === 5 ? "report" : "goal", classId: first, studentId: extra, goalId };
  }
  if (area !== "class" || extra !== undefined) return { name: "not-found" };
  if (!first) return { name: "classes" };
  if (first === "new" && !second) return { name: "new-class" };
  if (first === "invite" && !second) return { name: "invitations" };
  if (first === "boards" && !second) return { name: "boards" };
  if (first === "license" && !second) return { name: "license" };
  if (first === "licenses" && !second) return { name: "licenses" };
  if (first === "about-for-schools" && !second) return { name: "about-for-schools" };
  if (first === "account" && !second) return { name: "delete-account" };
  if (first === "assignments" && !second) return { name: "assignments" };
  if (first === "copy" && !second) return { name: "shared-copy" };
  if (first === "board" && second && ID.test(second)) return { name: "board", boardId: second };
  if (first === "approval" && second === "document") return { name: "approval-document" };
  if (first === "approval" && second && ID.test(second)) return { name: "approval", organizationId: second };
  if (first === "school" && second && ID.test(second)) return { name: "school", organizationId: second };
  if (RESERVED.includes(first) || !ID.test(first)) return { name: "not-found" };
  const page = second ?? "";
  return Object.hasOwn(CLASS_PAGES, page)
    ? { name: CLASS_PAGES[page as keyof typeof CLASS_PAGES], classId: first }
    : { name: "not-found" };
}

export function pathOf(route: Route): string {
  const path = plainPath(route);
  // Moving about in the demo stays in the demo.
  return inDemo() ? path.replace(/^\/class(?=\/|$)/, "/class/demo") : path;
}

function plainPath(route: Route): string {
  switch (route.name) {
    case "license":
      return "/class/license";
    case "licenses":
      return "/class/licenses";
    case "about-for-schools":
      return "/class/about-for-schools";
    case "delete-account":
      return "/class/account";
    case "access-log":
      return `/class/${route.classId}/access-log`;
    case "not-in-demo":
    case "classes":
      return "/class";
    case "new-class":
      return "/class/new";
    case "approval":
      return `/class/approval/${route.organizationId}`;
    case "approval-document":
      return "/class/approval/document";
    case "students":
      return `/class/${route.classId}`;
    case "add-students":
      return `/class/${route.classId}/add`;
    case "people":
      return `/class/${route.classId}/people`;
    case "joining":
      return `/class/${route.classId}/joining`;
    case "class-settings":
      return `/class/${route.classId}/settings`;
    case "school":
      return `/class/school/${route.organizationId}`;
    case "invitations":
      return "/class/invite";
    case "join":
      return "/join";
    case "student-work":
      return `/join/work/${route.workId}`;
    case "boards":
      return "/class/boards";
    case "board":
      return `/class/board/${route.boardId}`;
    case "assignments":
      return "/class/assignments";
    case "shared-copy":
      return "/class/copy";
    case "assignment":
      return `/class/assignment/${route.assignmentId}`;
    case "assignment-form":
      return `/class/assignment/${route.assignmentId}/form`;
    case "assignment-settings":
      return `/class/assignment/${route.assignmentId}/settings`;
    case "assignment-give":
      return `/class/assignment/${route.assignmentId}/give`;
    case "work":
      return `/class/${route.classId}/work`;
    case "live":
      return `/class/${route.classId}/live`;
    case "goals":
      return `/class/${route.classId}/goals`;
    case "goal":
      return `/class/${route.classId}/goals/${route.studentId}/${route.goalId}`;
    case "report":
      return `/class/${route.classId}/goals/${route.studentId}/${route.goalId}/report`;
    case "live-board":
      return `/class/${route.classId}/live/${route.workId}`;
    case "marking":
      return `/class/${route.classId}/work/${route.workId}`;
    case "work-board":
      return `/class/${route.classId}/work/${route.workId}/board`;
    case "work-replay":
      return `/class/${route.classId}/work/${route.workId}/replay`;
    case "not-found":
      return "/class";
  }
}

/** Why signing in didn't happen, from the address the server sent the browser back to. */
export function refusalFrom(search: string): SignInRefusal | null {
  const given = new URLSearchParams(search).get("sign-in");
  return SIGN_IN_REFUSALS.find((refusal) => refusal === given) ?? null;
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
/** The address of the screen shown: where "Back" is undone to while something unsaved is asked about. */
let shown = "";

function popped() {
  if (!unsaved()) {
    shown = window.location.pathname;
    changed();
    return;
  }
  // The screen stays; if they may leave, the same step back is taken again.
  window.history.pushState(null, "", shown);
  void mayLeave().then((may) => may && window.history.back());
}

export function subscribe(listener: () => void): () => void {
  if (!listeners.size) {
    shown = window.location.pathname;
    window.addEventListener("popstate", popped);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("popstate", popped);
  };
}

export const currentPath = () => window.location.pathname;

export function navigate(route: Route, { replace = false } = {}): void {
  const go = () => {
    const path = pathOf(route);
    if (replace) window.history.replaceState(null, "", path);
    else window.history.pushState(null, "", path);
    shown = path;
    changed();
  };
  // With something unsaved, it is saved (or they are asked) first.
  if (unsaved()) void mayLeave().then((may) => may && go());
  else go();
}

/** Takes ?sign-in=… out of the address once it has been read, so a reload doesn't show it again. */
export function clearSearch(): void {
  window.history.replaceState(null, "", window.location.pathname);
}
