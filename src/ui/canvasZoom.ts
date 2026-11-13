import { create } from "zustand";

/**
 * The board's zoom, kept apart from the app's state: it changes on every step of
 * a pinch or Ctrl + scroll, and only the zoom percentage shows it. Held in the
 * app, every step would redraw the toolbars, outline and details panel too.
 */
export const useCanvasZoom = create<{ readonly zoom: number }>(() => ({ zoom: 1 }));

export function setCanvasZoom(zoom: number) {
  useCanvasZoom.setState({ zoom });
}
