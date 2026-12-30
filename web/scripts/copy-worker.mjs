// MapLibre 6 finds its web worker next to its own module, which a bundler
// moves. Serve the worker as a plain static file instead; the map calls
// setWorkerUrl() with this path.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const dist = path.dirname(require.resolve("maplibre-gl/package.json"));
mkdirSync("public", { recursive: true });
copyFileSync(path.join(dist, "dist", "maplibre-gl-worker.mjs"), path.join("public", "maplibre-gl-worker.js"));
