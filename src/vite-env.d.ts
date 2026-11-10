/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_E2E?: string;
}

interface Window {
  /** Where Excalidraw loads its fonts from (set in index.html). */
  EXCALIDRAW_ASSET_PATH?: string | string[];
}
