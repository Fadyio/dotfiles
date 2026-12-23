// The shared collapsed call line:
//   ✓ read ~/src/index.ts  42 lines  0.3s
// renderCall draws it while running (status ·, no duration); renderResult
// rewrites the SAME component (via context.state.callComponent, the same
// trick Pi's edit renderer uses) with the final status ✓/✗, the dim summary
// and context.durationMs. Expanded views redraw it as the header line.
import type { Theme } from "@earendil-works/pi-coding-agent";
import type { ToolRenderContext } from "@earendil-works/pi-coding-agent/dist/core/extensions/types.ts";
import { Text } from "@earendil-works/pi-tui";

/** Neutral mark for a tool that is still running (ok === null). */
const RUNNING_MARK = "·";

/** Shared row state the call/result slots pass to each other. */
interface CallState {
	callComponent?: unknown;
	[key: string]: unknown;
}
export type RenderContext = ToolRenderContext<CallState, Record<string, unknown>>;

function statusMark(theme: Theme, isError: boolean, ok: boolean | null): string {
	if (ok === null) return theme.fg("muted", RUNNING_MARK);
	if (isError) return theme.fg("error", "✗");
	return theme.fg("success", "✓");
}

export function callLine(
	name: string,
	key: string,
	suffix: string,
	summary: string,
	dur: string,
	theme: Theme,
	isError = false,
	ok: boolean | null = null,
): string {
	let out = `${statusMark(theme, isError, ok)} `;
	out += theme.fg("toolTitle", theme.bold(name));
	if (key) out += ` ${theme.fg("accent", key)}`;
	if (suffix) out += theme.fg("muted", suffix);
	if (summary) out += `  ${theme.fg("dim", summary)}`;
	if (dur) out += `  ${theme.fg("muted", dur)}`;
	return out;
}

/**
 * Rewrite the call component in place. renderResult results are drawn below
 * the call in the same box; in collapsed mode we instead hide the result box
 * body (empty Text) and put the summary on the call line so the whole row is
 * exactly one line.
 */
export function updateCallLine(
	context: RenderContext,
	name: string,
	key: string,
	summary: string,
	dur: string,
	suffix: string,
	theme: Theme,
	isError = false,
	ok: boolean | null = null,
): void {
	const comp = context.state?.callComponent as { setText?: (s: string) => void } | undefined;
	if (!comp || comp === context.lastComponent) return; // same slot: setCallText owns it
	comp.setText?.(callLine(name, key, suffix, summary, dur, theme, isError, ok));
}

/**
 * Reuse this slot's previous Text; pi-tui keeps its wrapped lines when the text is unchanged.
 * Self-shell renderers own the `outputPad` setting (docs/extensions.md), so
 * both new and reused components get paddingX = context.outputPad.
 */
export function setCallText(context: RenderContext, content: string): Text {
	const pad = context.outputPad ?? 0;
	const comp = context.lastComponent instanceof Text ? context.lastComponent : new Text("", pad, 0);
	comp.setPaddingX(pad);
	comp.setText(content);
	return comp;
}

/**
 * Result-slot text. lastComponent is slot-specific, so in renderResult it is
 * the previous result component, never the call component; a non-Text (an
 * image or diff from next()) is replaced by a fresh Text.
 */
export const setResultText = setCallText;

export function withCallReg<Args, R>(
	fn: (args: Args, theme: Theme, context: ToolRenderContext<CallState, Args>) => R,
): (args: Args, theme: Theme, context: ToolRenderContext<CallState, Args>) => R {
	return (args, theme, context) => {
		const comp = fn(args, theme, context);
		if (context.state && comp) context.state.callComponent = comp;
		return comp;
	};
}

/**
 * Expanded view: the call slot shows the screenshot-style header ("bash <cmd>",
 * "read ~/path (N lines)") instead of the one-line summary, so the header is
 * not drawn twice. Returns the body without that header line.
 */
export function moveHeaderToCall(context: RenderContext, out: string[]): string {
	const [header, ...body] = out;
	const comp = context.state?.callComponent as { setText?: (s: string) => void } | undefined;
	if (header !== undefined && comp && comp !== context.lastComponent && typeof comp.setText === "function") {
		comp.setText(header);
		return body.join("\n");
	}
	return out.join("\n");
}
