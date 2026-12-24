/** The class area's entry, loaded on demand by src/main.tsx for /class and /join. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { ClassApp } from "./screens/ClassApp";

export function start(root: HTMLElement): void {
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary scope="app">
        <ClassApp />
      </ErrorBoundary>
    </StrictMode>,
  );
}
