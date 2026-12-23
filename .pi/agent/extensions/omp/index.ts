// omp: opencode-colored composer + footer + tool rendering, in one folder.
//
//   index.ts  — wiring (footer/editor via session_start, renderers)
//   footer.ts — the OmpEditor composer and status line
//   editor.ts — VimEditor
//   icons.ts  — Nerd Font glyphs
//   tools/*   — pi.registerToolRenderer renderers (never registerTool)
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import ompFooter from "./footer.ts";
import { registerToolRenderers } from "./tools/index.ts";

export default function omp(pi: ExtensionAPI) {
	registerToolRenderers(pi);
	ompFooter(pi);
}
