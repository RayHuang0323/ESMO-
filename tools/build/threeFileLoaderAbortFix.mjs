// ============================================================================
//  tools/build/threeFileLoaderAbortFix.mjs — TD-90 (MOBA Core Unification, 2026-12-08). Build-time patch for three r160 FileLoader.
//
//  Root cause: three 0.160.1 FileLoader (stream branch, used when an onProgress callback is given — GLTFLoader passes one) reads the body with
//     reader.read().then( ( { done, value } ) => { … } );
//  and no rejection handler. When the download is aborted (navigation away, network drop, Firefox cancelling the fetch) reader.read() rejects
//  ⇒ an unhandled rejection ("Error in input stream") is logged and the ReadableStream is never closed or errored ⇒ response.arrayBuffer()
//  never settles ⇒ the GLB load promise hangs forever (no onError, no retry, the loading UI waits).
//  Fix (same as upstream three, later releases): pass the error to the stream — `( e ) => { controller.error( e ); }` — so the Response body
//  rejects, FileLoader's own .catch runs and the loader's onError fires.
//
//  · Applies to the production bundle (Rollup transform on node_modules/three/build/three.module.js). Pure presentation/loading layer:
//    no simulation file, no fingerprint involved.
//  · Exact-match guard: the pattern must occur EXACTLY once, otherwise the build fails (a three upgrade must re-check this, not skip silently).
//  · Not applied to the dev server's esbuild pre-bundle (vite dev): TD-90 is a production issue; documented in the handoff.
//  Proof: tools/mcu/check_three_abort_fix.mjs (pattern / patched text) + browser P6 (forced aborts, 0 page errors, onError fires).
// ============================================================================
export const THREE_ABORT_FIX_TARGET = /[\\/]node_modules[\\/]three[\\/]build[\\/]three\.module\.js$/;
// The tail of readData(): enqueue, recurse, close the else branch and the .then( callback ) — capture the final `} );` of .then.
const PATTERN = /(controller\.enqueue\( value \);\s*readData\(\);\s*\}\s*)\} \);/g;

/** Returns the patched source; throws unless the pattern occurs exactly once. */
export function patchThreeFileLoader(code) {
  const hits = code.match(PATTERN) ?? [];
  if (hits.length !== 1) throw new Error(`threeFileLoaderAbortFix: expected exactly 1 FileLoader readData() .then( … ) in three.module.js, found ${hits.length} (three upgraded? re-check TD-90)`);
  return code.replace(PATTERN, "$1}, ( e ) => { controller.error( e ); } );");
}

/** Vite plugin (build only). */
export function threeFileLoaderAbortFix() {
  return {
    name: "esmo-three-fileloader-abort-fix",
    apply: "build",
    transform(code, id) {
      if (!THREE_ABORT_FIX_TARGET.test(id.split("?")[0])) return null;
      return { code: patchThreeFileLoader(code), map: null };
    },
  };
}
