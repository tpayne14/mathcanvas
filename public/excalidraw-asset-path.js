// Excalidraw loads its fonts from this path instead of a CDN (scripts/copy-excalidraw-assets.mjs copies them there).
// A classic script runs before the app's modules, so the path is set before Excalidraw's code reads it. It's a file,
// not an inline script, so the Content-Security-Policy in public/_headers can forbid inline scripts.
window.EXCALIDRAW_ASSET_PATH = "/excalidraw-assets/";
