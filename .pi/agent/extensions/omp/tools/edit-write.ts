// edit / write rendering: keep the diff visible even when collapsed, with a
// compact call line ("✓ edit ~/path +A -R") and the result body delegated to
// next()'s renderResult so Pi's diff rendering is kept. Pi's own renderers
// (dist/core/tools/renderers/{edit,write}.js): edit's renderCall builds a
// Box whose first child is the header Text (the diff preview is the second
// child) and write's returns a WriteCallRenderComponent (a Text subclass)
// holding "write <path>\n\n<preview>". So the header rewrite has exactly two
// real shapes — Box first-child Text (edit) or Text first line (write) — and
// write's Text is never Pi's plain Text. When next() has no renderer (or
// throws) we fall back to a compact call line and a plain-text body.
import type { AgentToolResult, Theme, ToolRenderers, ToolRenderResultOptions } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { durationText, pathArg, resultText, sanitizeToolText, shortenHome } from "./shared.ts";
import { callLine, updateCallLine, type RenderContext } from "./call.ts";
import { diffCounts } from "./parse.ts";

/** Line count of written content; a trailing newline does not start a new line. */
function lineCount(content: string): number {
	return content.replace(/\n$/, "").split("\n").length;
}

function summaryFor(toolName: string, args: Record<string, unknown>, result: AgentToolResult<unknown>): string {
	if (toolName === "edit") {
		const details = result.details as { diff?: unknown } | undefined;
		const counts = diffCounts(typeof details?.diff === "string" ? details.diff : undefined);
		return counts ? `+${counts.add} -${counts.del}` : "";
	}
	const content = typeof args.content === "string" ? args.content : "";
	return content ? `+${lineCount(content)}` : "";
}

function compactLine(toolName: string, args: Record<string, unknown>, summary: string, dur: string, theme: Theme, isError: boolean, ok: boolean | null): string {
	const p = pathArg(args);
	const key = p ? shortenHome(p) : "";
	return callLine(toolName, key, "", summary, dur, theme, isError, ok);
}

function ownCall(toolName: string, args: Record<string, unknown>, theme: Theme, context: RenderContext): Text {
	const summary = toolName === "write" && typeof args.content === "string" && args.content
		? `+${lineCount(args.content)}`
		: "";
	// Delegated edit/write keep Pi's default (Box) shell, which applies
	// outputPad itself; this fallback only runs when next() has no renderer.
	const pad = context.outputPad ?? 0;
	const comp = (context.lastComponent as Text | undefined) ?? new Text("", pad, 0);
	comp.setPaddingX(pad);
	comp.setText(compactLine(toolName, args, summary, durationText(context.durationMs), theme, false, null));
	// Remember for renderResult (unless a delegated Box already claimed the slot).
	if (!context.state.callComponent || context.state.callComponent instanceof Text) {
		context.state.callComponent = comp;
	}
	return comp;
}

interface DelegatedCall {
	children?: unknown;
	setText?: (s: string) => void;
	text?: unknown;
}

/**
 * Rewrite the header of Pi's delegated call component. Two real shapes:
 * edit's Box (header = first child Text) and write's Text subclass (header =
 * first line of its text; the preview below must survive). Anything else is
 * left alone — the own-Text path (updateCallLine) handles our fallback.
 */
function rewriteHeader(context: RenderContext, toolName: string, args: Record<string, unknown>, summary: string, theme: Theme, isError: boolean): boolean {
	try {
		const dur = durationText(context.durationMs);
		const line = compactLine(toolName, args, summary, dur, theme, isError, !isError);
		const comp = context.state?.callComponent as DelegatedCall | undefined;
		if (!comp) return false;
		if (Array.isArray(comp.children) && comp.children.length) {
			const first = comp.children[0] as { setText?: (s: string) => void } | undefined;
			if (first && typeof first.setText === "function") {
				first.setText(line);
				return true;
			}
		}
		if (typeof comp.setText === "function" && typeof comp.text === "string") {
			const nl = comp.text.indexOf("\n");
			comp.setText(nl === -1 ? line : `${line}${comp.text.slice(nl)}`);
			return true;
		}
		return false;
	} catch {
		return false;
	}
}

export function makeEditWrite(toolName: string, next: (() => ToolRenderers | undefined) | undefined) {
	let cachedNext: ToolRenderers | undefined;
	let resolved = false;
	const getNext = () => {
		if (!resolved) {
			resolved = true;
			try { cachedNext = next?.(); } catch { cachedNext = undefined; }
		}
		return cachedNext;
	};

	const renderCall = (args: Record<string, unknown>, theme: Theme, context: RenderContext) => {
		try {
			const n = getNext();
			if (n?.renderCall) {
				const comp = n.renderCall(args, theme, context);
				if (comp) {
					context.state.callComponent = comp;
					return comp;
				}
			}
		} catch {
			// fall through to our own compact line
		}
		return ownCall(toolName, args, theme, context);
	};

	const renderResult = (result: AgentToolResult<unknown>, options: ToolRenderResultOptions, theme: Theme, context: RenderContext) => {
		const args = context.args ?? {};
		const summary = summaryFor(toolName, args, result);
		const isErr = context.isError || !!result.isError;
		const dur = durationText(context.durationMs);

		let body: ReturnType<NonNullable<ToolRenderers["renderResult"]>> | undefined;
		let delegated = false;
		try {
			const n = getNext();
			if (n?.renderResult) {
				body = n.renderResult(result, options, theme, context);
				delegated = !!body;
			}
		} catch {
			delegated = false;
		}

		// Compact status/counts on the call line. When the body was delegated,
		// the call component came from Pi too (edit's Box / write's Text
		// subclass): rewrite its header. Our own fallback call is a plain
		// Text, rewritten via updateCallLine.
		const callComp = context.state?.callComponent;
		const delegatedCall = delegated && !!callComp && !(callComp instanceof Text && callComp.constructor === Text);
		if (delegatedCall) {
			rewriteHeader(context, toolName, args, isErr && summary ? `${summary} · error` : summary, theme, isErr);
		} else {
			const p = pathArg(args);
			updateCallLine(context, toolName, p ? shortenHome(p) : "",
				isErr && summary ? `${summary} · error` : summary, dur, "", theme, isErr, !isErr);
		}

		if (!delegated || !body) {
			const t = resultText(result);
			// Fallback body: for edit, show the diff text itself when present.
			const details = result.details as { diff?: unknown } | undefined;
			const diffText = toolName === "edit" && typeof details?.diff === "string" ? sanitizeToolText(details.diff) : t;
			body = new Text(diffText ? theme.fg("toolOutput", diffText) : "", context.outputPad ?? 0, 0);
		}
		return body;
	};

	return { renderCall, renderResult };
}
