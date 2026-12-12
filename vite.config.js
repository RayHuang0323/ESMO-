import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
//  TD-90（MOBA Core Unification）：three r160 FileLoader 中斷下載時不處理 reader.read() 的拒絕 ⇒ GLB 載入永遠卡住。build 時補上 controller.error（與 three 上游相同）。
import { threeFileLoaderAbortFix } from "./tools/build/threeFileLoaderAbortFix.mjs";

export default defineConfig({
  base: "/ESMO-/",
  plugins: [react(), threeFileLoaderAbortFix()],
  // The canonical CS simulation imports presentation modules. Worker bundles
  // must not execute Vite's CSS-to-document injector; the page still owns CSS.
  worker: {
    plugins: () => [{
      name: "worker-presentation-css-boundary",
      enforce: "pre",
      resolveId(id) {
        if (/\.css(?:\?|$)/.test(id)) return "\0worker-presentation-css";
        return null;
      },
      load(id) {
        return id === "\0worker-presentation-css" ? "export {};" : null;
      },
    }],
  },
  server: { host: "127.0.0.1" },
});
