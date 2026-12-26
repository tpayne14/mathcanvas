/** The class area's entry, loaded on demand by src/main.tsx for /class and /join. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { inDemo, parsePath } from "./logic/router";
import { takeShareLink } from "./logic/shareLink";
import { ClassApp } from "./screens/ClassApp";

export async function start(root: HTMLElement): Promise<void> {
  // The demo class answers for the server itself, before any screen asks anything.
  if (inDemo()) (await import("./logic/demo/install")).startDemo();
  // A share link's token leaves the address before anything else happens.
  const takeShared = () => {
    if (parsePath(window.location.pathname).name === "shared-copy") takeShareLink();
  };
  takeShared();
  // Another link pasted into this tab, signed in or not.
  window.addEventListener("hashchange", takeShared);
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary scope="app">
        <ClassApp />
      </ErrorBoundary>
    </StrictMode>,
  );
}
