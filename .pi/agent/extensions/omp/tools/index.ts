// Tool renderer wiring: pi.registerToolRenderer(resolver) for read, bash,
// ls, find, grep, edit and write. Never pi.registerTool — Pi's built-in tools
// and pi-fff own execution. Any other tool returns next().
import type { ExtensionAPI, ToolRenderers } from "@earendil-works/pi-coding-agent";
import { renderBashCall, renderBashResult } from "./bash.ts";
import { withCallReg } from "./call.ts";
import { makeEditWrite } from "./edit-write.ts";
import { renderFindCall, renderFindResult } from "./find.ts";
import { renderGrepCall, renderGrepResult } from "./grep.ts";
import { renderLsCall, renderLsResult } from "./ls.ts";
import { makeReadRenderResult, renderReadCall } from "./read.ts";

// "self": no padded background box, so a collapsed call is one line with a
// single blank line above it (docs/extensions.md "Custom Rendering"). edit and
// write keep Pi's default shell because their diff body comes from next().
const SHELL = "self" as const;

const TOOLS = new Set(["read", "bash", "ls", "find", "grep", "edit", "write"]);

/**
 * A self-shell renderer pair. Pi calls these only for the tools in TOOLS, whose
 * parameter schemas are all objects, so `args` is always a record and the
 * context state is the one our renderCall wrote. ToolRenderers erases both to
 * `unknown`/`any`, so the typed pair needs one cast.
 */
function own<C, R>(renderCall: C, renderResult: R): ToolRenderers {
	// SAFETY: args are object records and state is ours (see above).
	return { renderShell: SHELL, renderCall, renderResult } as unknown as ToolRenderers;
}

export function registerToolRenderers(pi: ExtensionAPI): void {
	pi.registerToolRenderer((toolName, next) => {
		if (!TOOLS.has(toolName)) return next();
		try {
			switch (toolName) {
				case "bash":
					return own(withCallReg(renderBashCall), renderBashResult);
				case "read": {
					let cached: ReturnType<typeof next>;
					let done = false;
					const imageNext = () => {
						if (!done) {
							done = true;
							try { cached = next(); } catch { cached = undefined; }
						}
						return cached;
					};
					return own(withCallReg(renderReadCall), makeReadRenderResult(imageNext));
				}
				case "ls":
					return own(withCallReg(renderLsCall), renderLsResult);
				case "find":
					return own(withCallReg(renderFindCall), renderFindResult);
				case "grep":
					return own(withCallReg(renderGrepCall), renderGrepResult);
				case "edit":
					return makeEditWrite("edit", next) as ToolRenderers;
				case "write":
					return makeEditWrite("write", next) as ToolRenderers;
			}
		} catch {
			return next();
		}
	});
}
