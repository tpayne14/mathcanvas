/** The class area's addresses, and moving between them with the History API. No router package. */
import { SIGN_IN_REFUSALS, type SignInRefusal } from "../../../shared/auth";

export type Route =
  | { name: "classes" }
  | { name: "new-class" }
  | { name: "approval"; organizationId: string }
  | { name: "approval-document" }
  | { name: "students"; classId: string }
  | { name: "add-students"; classId: string }
  | { name: "people"; classId: string }
  | { name: "joining"; classId: string }
  | { name: "class-settings"; classId: string }
  | { name: "school"; organizationId: string }
  | { name: "invitations" }
  | { name: "join" }
  | { name: "boards" }
  | { name: "board"; boardId: string }
  | { name: "not-found" };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const CLASS_PAGES = {
  "": "students",
  add: "add-students",
  people: "people",
  joining: "joining",
  settings: "class-settings",
} as const;

export function parsePath(pathname: string): Route {
  const [area, first, second, extra] = pathname.split("/").slice(1);
  const rest = pathname.split("/").slice(2).filter(Boolean);
  if (area === "join" && rest.length === 0) return { name: "join" };
  if (area !== "class" || extra !== undefined) return { name: "not-found" };
  if (!first) return { name: "classes" };
  if (first === "new" && !second) return { name: "new-class" };
  if (first === "invite" && !second) return { name: "invitations" };
  if (first === "boards" && !second) return { name: "boards" };
  if (first === "board" && second && ID.test(second)) return { name: "board", boardId: second };
  if (first === "approval" && second === "document") return { name: "approval-document" };
  if (first === "approval" && second && ID.test(second)) return { name: "approval", organizationId: second };
  if (first === "school" && second && ID.test(second)) return { name: "school", organizationId: second };
  if (["new", "invite", "approval", "school", "boards", "board"].includes(first) || !ID.test(first))
    return { name: "not-found" };
  const page = second ?? "";
  return Object.hasOwn(CLASS_PAGES, page)
    ? { name: CLASS_PAGES[page as keyof typeof CLASS_PAGES], classId: first }
    : { name: "not-found" };
}

export function pathOf(route: Route): string {
  switch (route.name) {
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
    case "boards":
      return "/class/boards";
    case "board":
      return `/class/board/${route.boardId}`;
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

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

export const currentPath = () => window.location.pathname;

export function navigate(route: Route, { replace = false } = {}): void {
  const path = pathOf(route);
  if (replace) window.history.replaceState(null, "", path);
  else window.history.pushState(null, "", path);
  changed();
}

/** Takes ?sign-in=… out of the address once it has been read, so a reload doesn't show it again. */
export function clearSearch(): void {
  window.history.replaceState(null, "", window.location.pathname);
}
