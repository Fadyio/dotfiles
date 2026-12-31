// opencode's prompt in its dark theme colors: a shaded panel with a mode-colored
// left bar, and a plain status line under it.
//
//   ┃  your prompt
//   ╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀
//   ~/path · main *2 · model · thinking · ctx · $cost · tok/s        LSP · title
//
// Segment order and drop rules follow oh-my-pi's `default` status-line preset.
// pi-lens's LSP status and widget summary sit on the right; other extension
// statuses keep one row under the composer.
import os from "node:os";
import type { ExtensionAPI, ExtensionContext, KeybindingsManager, ReadonlyFooterDataProvider, SessionEntry } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences, truncateToWidth, visibleWidth, type EditorTheme, type TUI, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { VimEditor } from "./editor.ts";
import { G, SPINNER } from "./icons.ts";
import { contextBar, formatCost, formatTokens } from "./bar.ts";
import { scannerFrame } from "./scanner.ts";

// opencode dark (v2) palette: neutral grays, blue accent, purple for the thinking staircase.
const M = {
	text: "#eeeeee",
	subtext: "#b0b0b0",
	muted: "#808080",
	separator: "#585870",
	idle: "#808080",
	blue: "#7699fe",
	green: "#9ee77a",
	yellow: "#e5c07b",
	peach: "#f5a742",
	red: "#ef6c6c",
	purple: "#a383e2",
	orange: "#ecb081",
};

const rgb = (hex: string) => {
	const n = Number.parseInt(hex.slice(1), 16);
	return `${n >> 16};${(n >> 8) & 255};${n & 255}`;
};
const fg = (hex: string, s: string) => `\x1b[38;2;${rgb(hex)}m${s}\x1b[39m`;
const BG = (hex: string) => `\x1b[48;2;${rgb(hex)}m`;
/** Rows the base Editor drew last render. */
function visibleRows(editor: VimEditor): number | undefined {
	// SAFETY: pi-tui's Editor sets the private renderedVisibleLineCount in every render() (pi-tui 1.12.0);
	// undefined if a later Pi drops it, and callers fall back to Pi's own layout.
	const rows = (editor as unknown as { renderedVisibleLineCount?: unknown }).renderedVisibleLineCount;
	return typeof rows === "number" ? rows : undefined;
}

/**
 * Map an Omp autocomplete row to the base Editor row. Omp emits the hint
 * row, content rows, filler, the `↓ more` hint, the panel's bottom cap and
 * the status line before autocomplete, so padding = filler + below + 2 extra rows push
 * autocomplete down; the base expects its first item at rows+2. Filler/below
 * are the counts from the last render; `rows` is only needed by callers to
 * locate the first Omp autocomplete row (rows + padding + 1).
 */
export function forwardAutocompleteY(ompY: number, filler: number, below: number): number {
	const padding = filler + below + 2;
	return ompY - padding + 1;
}

// Strip every terminal sequence (SGR, OSC-8/52, APC), not just SGR, so an
// extension status cannot leak escapes into the composer row.
const stripAnsi = (s: string) => stripTerminalSequences(s);

// Each segment's text color
const BLOCK = {
	pi: M.blue,
	model: M.orange,
	path: M.blue,
	gitClean: M.green,
	gitDirty: M.peach,
	context: M.muted,
	cost: M.yellow,
	lspActive: M.green,
	lspFailed: M.red,
	lspInactive: M.subtext,
	title: M.subtext,
} as const;
const SEPARATOR = M.separator;
const COMPOSER_BG = "#2a2a3a"; // one step above the terminal background (Rex: #1e1e2e)
const PROMPT = M.blue;
const STATUSES = M.muted;

// Thinking staircase: filled steps are purple, the rest gray.
const THINK_STEPS = ["▂", "▃", "▄", "▆", "█"];
const THINK_LEVELS = ["minimal", "low", "medium", "high", "xhigh", "max"] as const;

/** "▂▃▄▆█ low" — steps up to the level are purple; off/unknown have no stairs. */
function thinkingText(level: string): string {
	if (level === "off") return fg(M.muted, "off");
	const idx = (THINK_LEVELS as readonly string[]).indexOf(level);
	if (idx === -1) return fg(M.muted, level);
	// minimal=0 filled, low=1, medium=2, high=3, xhigh=4, max=5
	const filled = idx; // minimal(0)->0 ... max(5)->5
	const stairs = THINK_STEPS.map((s, i) => (i < filled ? fg(M.purple, s) : fg(M.idle, s))).join("");
	return `${stairs} ${fg(M.text, level)}`;
}

/** Pi's own working message; other messages (retry, compaction, an extension's) are worth showing. */
const DEFAULT_WORKING = "Working";
/** Scanner frame length; renders come at least this often while working (the ticker). */
const SCANNER_MS = 60;
/** Home dir, resolved once instead of on every per-frame render. */
const HOME_DIR = os.homedir();

/**
 * Embedded status as opencode's running line: the scanner in the accent, then
 * `esc interrupt` for plain working, or Pi's message (retry, compaction...)
 * muted. Pi's own spinner glyph is dropped; the scanner replaces it.
 */
function statusText(text: string, frame: number, interruptKey: string): string {
	const [first = "", ...rest] = text.split(" ");
	// a leading non-letter token is Pi's spinner frame, not part of the message
	const message = (/^\P{L}+$/u.test(first) ? rest.join(" ") : text).trim();
	const scanner = scannerFrame(frame, PROMPT, COMPOSER_BG);
	if (!message || message === DEFAULT_WORKING) return `${scanner}  ${fg(M.text, interruptKey)} ${fg(STATUSES, "interrupt")}`;
	return `${scanner}  ${fg(STATUSES, message)}`;
}

// Context bar (gradientAt/contextBar) lives in bar.ts — pure, no Pi imports.

/**
 * tok/s color in the theme palette. Bands follow Artificial Analysis's output
 * speeds (artificialanalysis.ai, end to end; streaming alone runs a little higher):
 * frontier coding models run 50-120 (Opus 5.5 95, GPT-5.x 95-113), flash and
 * small models 120-250 (Sonnet 5.5 136, Haiku 5.5 238), specialist hardware
 * 250+ (Groq, Cerebras), and big reasoning models at max effort under 50.
 */
function rateColor(rate: number): string {
	if (rate < 50) return M.red;
	if (rate < 120) return M.peach;
	if (rate < 250) return M.green;
	return M.blue;
}
const LSP_STATUS_KEY = "pi-lens-lsp";
const LENS_WIDGET_KEY = "pi-lens";
// pi-prompt-template-model's live view of a delegated prompt (/review, /scout).
// Suppressed regardless of where the delegated agent runs (pane or in-process):
// this composer has no room for a second live progress widget, and the
// one-line "delegating to …" status and the result stay.
const PROMPT_SUBAGENT_WIDGET_KEY = "prompt-subagent-progress";
const PROMPT_INDENT = 2;
/** Cells before the prompt text: opencode's `┃` bar plus two cells of panel padding. */
const LEAD = 3;
/** Rows of writing space the prompt keeps even when empty. */
const MIN_PROMPT_ROWS = 2;
const ELASTIC_MIN = 8;
const PATH_MAX = 40;

/** Keep the tail of `text` in `max` cells, led by an ellipsis. */
function clampStart(text: string, max: number): string {
	if (visibleWidth(text) <= max) return text;
	const chars = [...text];
	let out = "";
	for (let i = chars.length - 1; i >= 0; i--) {
		if (visibleWidth(chars[i] + out) > max - 1) break;
		out = chars[i] + out;
	}
	return G.ellipsis + out;
}

function turnTimer(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	if (s < 60) return `${s}s`;
	if (s < 3600) return `${Math.floor(s / 60)}m`;
	return `${Math.min(99, Math.floor(s / 3600))}h`;
}

interface Seg {
	key: string;
	/** Plain text of the segment. */
	content: string;
	/** Text color. */
	color: string;
	/** Cells the content can shrink to before the segment drops; undefined: it never shrinks. */
	min?: number;
	shrink?: (cells: number) => string;
}

/** Codex's footer: plain colored text joined by dim dots, no blocks. */
function renderGroup(segs: Seg[]): string {
	return segs.map((seg) => fg(seg.color, seg.content)).join(fg(SEPARATOR, " · "));
}

/** Cells `renderGroup` takes: the contents plus 3 per " · " separator. */
const groupWidth = (segs: Seg[]) =>
	segs.length === 0 ? 0 : segs.reduce((w, s) => w + visibleWidth(s.content), 0) + 3 * (segs.length - 1);

export default function (pi: ExtensionAPI) {
	let ctxRef: ExtensionContext | undefined;
	// Concrete ui captured at session_start: after runner.invalidate() the
	// ctx.ui getter throws (assertActive), so shutdown must read this
	// reference, never ctxRef.ui. Each bind creates a fresh ui object in
	// 1.12.0, hence why the wrapper is (re)installed per session_start.
	let uiRef: any;
	let tuiRef: TUI | undefined;
	let footerData: ReadonlyFooterDataProvider | undefined;
	// pi-lens's widget, rendered into the bar instead of under it
	let lensWidget: { render(width: number): string[]; dispose?(): void; invalidate?(): void } | undefined;
	// Cached first lens line: pi-lens (4.9.0) mounts ONE widget object via
	// setWidget and mutates its internal state, signalling changes only by
	// calling the fake TUI's requestRender (its `renderInvalidator`). So the
	// cache is keyed on widget identity, invalidated whenever our
	// requestRender fires while the widget is installed, and TTL-capped at
	// 1s as a safety net. Renders then call lensWidget.render() at most
	// ~1/s (plus once per invalidation), not at ~17Hz ticker rate.
	const LENS_CACHE_MS = 1000;
	const lensCache = { widget: undefined as unknown, line: "", at: 0, dirty: true };
	function lensFirstLine(): string {
		const w = lensWidget;
		if (!w) return "";
		const now = Date.now();
		if (lensCache.widget === w && !lensCache.dirty && now - lensCache.at < LENS_CACHE_MS) return lensCache.line;
		let line = "";
		try { line = w.render(200)?.[0] ?? ""; } catch { line = ""; }
		Object.assign(lensCache, { widget: w, line, at: now, dirty: false });
		return line;
	}
	let workingSince: number | undefined;
	let ticker: ReturnType<typeof setInterval> | undefined;
	const git = { staged: 0, unstaged: 0, untracked: 0, inFlight: false, last: 0 };
	let gitPoll: ReturnType<typeof setInterval> | undefined;
	// Output tokens per second of the latest reply, timed from its first streamed token (see turn_start below).
	const stream = { firstAt: 0, chars: 0, thinking: false, rate: 0 };

	const requestRender = () => {
		// pi-lens signals widget updates only via this callback (its fake TUI
		// requestRender), so any render request may carry a fresh lens line.
		if (lensWidget) lensCache.dirty = true;
		tuiRef?.requestRender();
	};

	const disposeLensWidget = () => {
		// pi-lens components expose invalidate(), not dispose(); call both so
		// its renderInvalidator/setRenderCallback are cleared (F11).
		try { lensWidget?.dispose?.(); } catch { /* replaced/dead widget */ }
		try { lensWidget?.invalidate?.(); } catch { /* replaced/dead widget */ }
		lensWidget = undefined;
		Object.assign(lensCache, { widget: undefined, line: "", at: 0, dirty: true });
	};

	// pi-lens interception, as a handler the single setWidget wrapper on the
	// per-bind ui object calls through ui.__ompLensHandler. In 1.12.0 each
	// bind creates a fresh ExtensionUIContext (reload does not reuse the ui
	// object), so the wrapper is installed per session_start and re-pointed
	// at the live instance; uiRef below keeps the concrete object so
	// shutdown can unwrap it before ctx is invalidated.
	const lensHandler = (key: string, content: any, options: any, pass: (k: string, c: any, o: any) => void) => {
		if (key === PROMPT_SUBAGENT_WIDGET_KEY) return pass(key, undefined, options);
		if (key !== LENS_WIDGET_KEY) return pass(key, content, options);
		disposeLensWidget();
		if (typeof content === "function") {
			// pi-lens's factory gets a fake TUI above (Pi passes the full
			// object); if it touches other TUI APIs, fall back to no widget
			// instead of throwing through pi-lens's setWidget caller.
			try {
				lensWidget = content({ requestRender, terminal: tuiRef?.terminal }, uiRef?.theme);
			} catch {
				lensWidget = undefined;
			}
		} else lensWidget = undefined;
		requestRender();
		return pass(key, undefined, options);
	};

	async function refreshGit(force = false) {
		if (!ctxRef || git.inFlight || (!force && Date.now() - git.last < 1000)) return;
		git.inFlight = true;
		try {
			const result = await pi.exec("git", ["status", "--porcelain"], { cwd: ctxRef.cwd, timeout: 5000 });
			let staged = 0;
			let unstaged = 0;
			let untracked = 0;
			if (result.code === 0) {
				for (const line of result.stdout.split("\n")) {
					if (line.length < 2) continue;
					if (line.startsWith("??")) untracked++;
					else {
						if (line[0] !== " ") staged++;
						if (line[1] !== " ") unstaged++;
					}
				}
			}
			const changed = staged !== git.staged || unstaged !== git.unstaged || untracked !== git.untracked;
			Object.assign(git, { staged, unstaged, untracked });
			if (changed) requestRender();
		} catch {
			// not a repo or git missing: counts stay as they were
		} finally {
			git.last = Date.now();
			git.inFlight = false;
		}
	}

	// Whole session, like Pi's footer getSessionStats: getEntries() is append-only
	// (abandoned /tree branches included), so only new entries are summed since
	// the last render, keyed on the manager instance / session id and resetting
	// when the entry count shrinks or the session changes.
	const costCache = { manager: undefined as unknown, sessionId: undefined as string | undefined, leafId: undefined as string | null | undefined, count: 0, total: 0 };
	// When getLeafId() is undefined (a future Pi renames it) the leaf-keyed
	// caches above/below can never hit; fall back to a 500ms time throttle
	// so renders don't walk the whole session at ticker rate.
	const FALLBACK_MS = 500;
	let costFallbackAt = 0;
	let contextFallbackAt = 0;
	// Entries Pi's own footer counts: usage records, assistant replies, tool results with
	// nested usage (subagents, codemode), branch summaries and compactions.
	function entryCost(entry: SessionEntry): number {
		let usage: { cost?: { total?: number } } | undefined;
		if (entry.type === "usage") usage = entry.usage;
		else if (entry.type === "message" && (entry.message.role === "assistant" || entry.message.role === "toolResult")) usage = entry.message.usage;
		else if (entry.type === "branch_summary" || entry.type === "compaction") usage = entry.usage;
		const cost = usage?.cost?.total;
		return typeof cost === "number" && Number.isFinite(cost) ? cost : 0;
	}
	function sessionCost(): number {
		const manager = ctxRef?.sessionManager;
		const sessionId = manager?.getSessionId?.();
		// every append moves the leaf (Pi's footer relies on this too): same leaf, same total,
		// so the per-frame path skips getEntries(), which copies the whole entry list
		const leafId = manager?.getLeafId?.();
		if (manager === costCache.manager && sessionId === costCache.sessionId && leafId !== undefined && leafId === costCache.leafId) return costCache.total;
		if (leafId === undefined && manager === costCache.manager && sessionId === costCache.sessionId && Date.now() - costFallbackAt < FALLBACK_MS) return costCache.total;
		costFallbackAt = Date.now();
		const entries = manager?.getEntries?.() ?? [];
		if (manager !== costCache.manager || sessionId !== costCache.sessionId || entries.length < costCache.count) {
			Object.assign(costCache, { manager, sessionId, count: 0, total: 0 });
		}
		for (let i = costCache.count; i < entries.length; i++) costCache.total += entryCost(entries[i]!);
		costCache.count = entries.length;
		costCache.leafId = leafId;
		return costCache.total;
	}

	// getContextUsage() rebuilds the session projection and walks the branch on
	// every call, so cache it like Pi's footer caches getSessionStats: recompute
	// only when session id, leaf id (moved by every append), or model changes.
	const contextCache = { sessionId: undefined as string | undefined, leafId: undefined as string | null | undefined, model: undefined as unknown, usage: undefined as ReturnType<ExtensionContext["getContextUsage"]> };
	function cachedContextUsage() {
		const ctx = ctxRef;
		if (!ctx) return undefined;
		const manager = ctx.sessionManager;
		const sessionId = manager?.getSessionId?.();
		const leafId = manager?.getLeafId?.();
		const model = ctx.model;
		if (leafId !== undefined && contextCache.sessionId === sessionId && contextCache.leafId === leafId && contextCache.model === model) {
			return contextCache.usage;
		}
		if (leafId === undefined && contextCache.sessionId === sessionId && contextCache.model === model && Date.now() - contextFallbackAt < FALLBACK_MS) {
			return contextCache.usage;
		}
		contextFallbackAt = Date.now();
		const usage = ctx.getContextUsage?.();
		Object.assign(contextCache, { sessionId, leafId, model, usage });
		return usage;
	}

	function segments(suppressSpinner = false): { left: Seg[]; right: Seg[] } {
		const ctx = ctxRef;
		const left: Seg[] = [];

		// spinner and the turn's time while working; nothing when idle.
		// Suppressed when Pi's embedded border status is showing (F3): the
		// border already carries spinner+message, so this avoids duplication.
		if (workingSince !== undefined && !suppressSpinner) {
			const spinner = `${SPINNER[Math.floor(Date.now() / 80) % SPINNER.length]} ${turnTimer(Date.now() - workingSince)}`;
			left.push({ key: "pi", content: spinner, color: BLOCK.pi });
		}

		// path: home as ~, the tail kept in 40 cells, shrinking to 8
		const home = HOME_DIR;
		const cwd: string = ctx?.cwd ?? process.cwd();
		const shown = cwd === home ? "~" : cwd.startsWith(`${home}/`) ? `~${cwd.slice(home.length)}` : cwd;
		const pathText = (cells: number) => `${G.folder} ${clampStart(shown, cells)}`;
		left.push({
			key: "path",
			content: pathText(PATH_MAX),
			color: BLOCK.path,
			min: ELASTIC_MIN + 2,
			shrink: (cells) => pathText(Math.max(ELASTIC_MIN, cells - 2)),
		});

		// git
		const branch = footerData?.getGitBranch?.();
		if (branch) {
			const dirty = git.staged + git.unstaged + git.untracked > 0;
			const counts: string[] = [];
			if (git.unstaged) counts.push(`*${git.unstaged}`);
			if (git.staged) counts.push(`+${git.staged}`);
			if (git.untracked) counts.push(`?${git.untracked}`);
			const text = `${G.branch} ${branch}${counts.length ? ` ${counts.join(" ")}` : ""}`;
			left.push({ key: "git", content: text, color: dirty ? BLOCK.gitDirty : BLOCK.gitClean });
		}

		// model · thinking (staircase). The segment content carries ANSI;
		// renderGroup re-wraps it in the model color, but the staircase's own
		// fg codes take precedence inside. Off/unknown render dimmed.
		const model = ctx?.model;
		const raw = model?.name || model?.id || "no-model";
		let modelText = `${G.model} ${raw.startsWith("Claude ") ? raw.slice(7) : raw}`;
		if (model?.reasoning) {
			const level = pi.getThinkingLevel?.() ?? "off";
			modelText += `${G.dot}${thinkingText(level)}`;
		}
		left.push({ key: "model", content: modelText, color: BLOCK.model });

		// context: 8-cell gradient bar + percent + used/window tokens (the bar barely moves on 1M windows).
		const usage = cachedContextUsage();
		const window: number = usage?.contextWindow ?? model?.contextWindow ?? 0;
		const percent: number | null = usage?.percent ?? null;
		if (window > 0 || usage?.tokens) {
			const bar = contextBar(percent === null ? 0 : percent);
			const pctText = percent === null ? "?%" : `${percent.toFixed(1)}%`;
			const used = typeof usage?.tokens === "number" ? formatTokens(usage.tokens) : "?";
			const tokText = window > 0 ? ` ${fg(M.muted, `${used}/${formatTokens(window)}`)}` : "";
			left.push({
				key: "context",
				content: `${G.context} ${bar} ${fg(M.text, pctText)}${tokText}`,
				color: BLOCK.context,
			});
		}

		// cost: always shown; see formatCost for why sub-cent totals get more digits
		left.push({ key: "cost", content: formatCost(sessionCost()), color: BLOCK.cost });

		// tok/s of the latest reply, colored by speed band
		if (stream.rate > 0) {
			const rc = rateColor(stream.rate);
			left.push({ key: "rate", content: `${G.rate} ${fg(rc, `${stream.rate.toFixed(1)} tok/s`)}`, color: rc });
		}

		const right: Seg[] = [];

		// pi-lens LSP status, colored by its state
		const lspStatus = stripAnsi(footerData?.getExtensionStatuses?.().get(LSP_STATUS_KEY) ?? "");
		// first widget line is " pi-lens  ts py  ●2E !1W"; keep what follows the name.
		// Cached (see lensFirstLine): no per-frame lens render, and a throwing
		// widget still cannot break the composer render.
		const lensLine = lensFirstLine();
		const lens = stripAnsi(lensLine).replace(/^\s*pi-lens\s*/, "");
		const lsp = [lspStatus, lens].map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join(G.dot);
		if (lsp) {
			let color: string = BLOCK.lspInactive;
			if (/failed|✗/i.test(lsp)) color = BLOCK.lspFailed;
			else if (/(?<!in)active|✓/i.test(lsp)) color = BLOCK.lspActive;
			right.push({ key: "lsp", content: `${G.code} ${lsp}`, color });
		}

		// session title, shrinking to 8 cells before it drops
		const name = pi.getSessionName?.()?.replace(/\s+/g, " ").trim();
		if (name) {
			right.push({
				key: "title",
				content: name,
				color: BLOCK.title,
				min: ELASTIC_MIN,
				shrink: (cells) => truncateToWidth(name, cells, G.ellipsis),
			});
		}
		return { left, right };
	}

	/**
	 * Fit the groups into `room` cells: the title shrinks, then drops, then the LSP status;
	 * the path shrinks; then the left group drops from its end.
	 */
	function fit(room: number, mode?: "suppressSpinner"): { left: string; right: string } {
		const { left, right } = segments(mode === "suppressSpinner");
		const width = () => groupWidth(left) + groupWidth(right) + (left.length && right.length ? 1 : 0);
		const shrink = (seg: Seg | undefined) => {
			if (!seg?.shrink || seg.min === undefined) return;
			const now = visibleWidth(seg.content);
			const target = Math.max(seg.min, now - (width() - room));
			if (target < now) seg.content = seg.shrink(target);
		};
		const drop = (segs: Seg[], key: string) => {
			const i = segs.findIndex((s) => s.key === key);
			if (i >= 0) segs.splice(i, 1);
		};
		if (width() > room) shrink(right.find((s) => s.key === "title"));
		for (const key of ["title", "lsp"]) if (width() > room) drop(right, key);
		if (width() > room) shrink(left.find((s) => s.key === "path"));
		for (const key of ["rate", "cost", "context", "git", "model", "path", "pi"]) {
			if (width() <= room) break;
			drop(left, key);
		}
		return { left: renderGroup(left), right: renderGroup(right) };
	}

	class OmpEditor extends VimEditor {
		/** Filler rows below the prompt in the last render, for mouse mapping. */
		#filler = 0;
		#hasBelow = false;
		/** True when the last render used the wide composer layout (not the <16 fallback). */
		#wide = false;
		/** Scroll/status facts recorded by renderTopBorder/renderBottomBorder during the last super.render(). */
		#topHiddenLineCount = 0;
		#topStatusText = "";
		#topIsStatus = false;
		#bottomHiddenLineCount = 0;
		readonly #keybindings: KeybindingsManager;

		/** The interrupt key as Pi shows it (escape by default), for the working line. */
		#interruptKey(): string {
			const keys = this.#keybindings.getKeys("app.interrupt");
			return (keys[0] ?? "escape").replace(/^escape$/, "esc");
		}

		constructor(tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) {
			// embedWorkingStatus: Pi renders working/compaction/retry status in
			// the top border instead of a duplicate standalone row. render()
			// shows that status (minus the border) on the hint row, and the footer
			// spinner segment is suppressed while it is showing.
			super(tui, theme, keybindings, { paddingX: 0, embedWorkingStatus: true });
			this.#keybindings = keybindings;
			tuiRef = tui;
		}

		// Record Pi's embedded working status (CustomEditor's protected seam) instead of
		// ANSI-parsing lines[0] afterwards; super then draws the border as usual.
		protected renderTopBorder(width: number, hiddenLineCount: number): string {
			this.#topHiddenLineCount = hiddenLineCount;
			this.#topStatusText = "";
			this.#topIsStatus = false;
			if (width > 0 && this.embedWorkingStatus) {
				// SAFETY: workingStatusIndicator is a plain JS field on CustomEditor but
				// private in its .d.ts, so read it through this cast (as editor.ts does
				// for pi-tui Editor's private state); absent on a future Pi means no status.
				const indicator = (this as unknown as { workingStatusIndicator?: { renderInBorder?: (w: number) => string } }).workingStatusIndicator;
				const text = stripAnsi(indicator?.renderInBorder?.(Math.max(1, width - 5)) ?? "").trim();
				if (text) {
					this.#topStatusText = text;
					this.#topIsStatus = true;
				}
			}
			return super.renderTopBorder(width, hiddenLineCount);
		}

		// Same protected seam for the bottom `↓ N more` border (pi-tui Editor).
		protected renderBottomBorder(width: number, hiddenLineCount: number): string {
			this.#bottomHiddenLineCount = hiddenLineCount;
			return super.renderBottomBorder(width, hiddenLineCount);
		}

		// The composer owns its padding (pi copies the editor padding setting onto custom editors).
		setPaddingX() {
			super.setPaddingX(0);
		}

		/** One panel row, as in opencode's prompt: the mode-colored `┃` bar, then the shaded panel. */
		#row(text: string, width: number): string {
			const inner = width - 1;
			const body = truncateToWidth(text, inner, "");
			const fill = " ".repeat(Math.max(0, inner - visibleWidth(body)));
			// keep the composer background through any inner background resets
			return `${this.borderColor("┃")}${BG(COMPOSER_BG)}${body.replaceAll("\x1b[49m", BG(COMPOSER_BG))}${fill}\x1b[49m`;
		}

		/** The panel's bottom edge: a `╹` cap under the bar and a half-block rim in the panel color. */
		#cap(width: number): string {
			return `${this.borderColor("╹")}${fg(COMPOSER_BG, "▀".repeat(Math.max(0, width - 1)))}`;
		}

		#statusRow(width: number, embeddedShowing: boolean): string {
			const room = Math.max(0, width - PROMPT_INDENT * 2);
			const { left, right } = fit(room, embeddedShowing ? "suppressSpinner" : undefined);
			const gap = Math.max(1, room - visibleWidth(left) - visibleWidth(right));
			return `${" ".repeat(PROMPT_INDENT)}${left}${" ".repeat(gap)}${right}`;
		}

		// opencode's prompt: a shaded panel with a mode-colored left bar, the status line under it.
		render(width: number): string[] {
			this.#wide = width >= 16;
			if (width < 16) return super.render(width);
			const contentWidth = width - LEAD - PROMPT_INDENT;
			// super.render() output is read-only (docs/tui.md): copy before use.
			const lines = [...super.render(contentWidth)];
			const rows = visibleRows(this);
			// Without the row count the composer can't be laid out: show Pi's own.
			if (rows === undefined) {
				this.#wide = false;
				return super.render(width);
			}
			// Top row: Pi's embedded working status (recorded by renderTopBorder,
			// like opencode's running line), else the scrolled-up hint (if any).
			const lead = " ".repeat(LEAD - 1);
			const topText = this.#topIsStatus
				? `${lead}${statusText(this.#topStatusText, Math.floor(Date.now() / SCANNER_MS), this.#interruptKey())}`
				: this.#topHiddenLineCount > 0
					? fg(SEPARATOR, `${lead}↑ ${this.#topHiddenLineCount} more`)
					: "";
			const out = [this.#row(topText, width)];
			for (let i = 1; i <= rows; i++) out.push(this.#row(`${lead}${lines[i] ?? ""}`, width));
			this.#filler = Math.max(0, MIN_PROMPT_ROWS - rows);
			for (let i = 0; i < this.#filler; i++) out.push(this.#row("", width));
			const below = this.#bottomHiddenLineCount > 0 ? fg(SEPARATOR, `${lead}↓ ${this.#bottomHiddenLineCount} more`) : "";
			this.#hasBelow = !!below;
			if (below) out.push(this.#row(below, width));
			out.push(this.#cap(width));
			out.push(this.#statusRow(width, this.#topIsStatus));
			for (const line of lines.slice(rows + 2)) out.push(`${" ".repeat(LEAD)}${line}`);
			return out;
		}

		// Mouse mapping. Pi's SGR parse is 0-based and dispatch subtracts the
		// component's origin, so event.y is the 0-based row within this
		// component. Editor.handleMouse expects y=1..rows for content rows
		// (its own render: top border at 0, content 1..rows, bottom border at
		// rows+1, autocomplete from rows+2). render() above emits: hint row
		// at 0 (where Editor's top border sits), content at 1..rows, filler,
		// the "↓ more" hint row, the bottom cap, the status line, then autocomplete. Walk
		// that layout: content rows pass through unchanged; filler/below/
		// cap/status are swallowed for clicks; autocomplete rows shift back.
		// Off-by-one (F4): Omp row rows+filler+below+3+j is the j-th
		// autocomplete row; the base expects rows+2+j, so forwards are
		// y - (filler+below+2) + 1 = y - padding + 1. Content is untouched.
		handleMouse(event: TuiMouseEvent) {
			if (!this.#wide) return super.handleMouse(event); // narrow fallback renders Editor verbatim
			const rows = visibleRows(this);
			if (rows === undefined) return super.handleMouse(event);
			const { y } = event;
			if (y === 0) {
				// Hint/status row: clicks focus the editor (base behaviour on
				// its top border); drags stay unhandled for text selection.
				if (event.type !== "click" || event.button !== "left") return undefined;
				return { handled: true, focus: true };
			}
			if (y <= rows) {
				return super.handleMouse({ ...event, x: event.x - LEAD, y, width: event.width - LEAD - PROMPT_INDENT });
			}
			const below = this.#hasBelow ? 1 : 0;
			const padding = this.#filler + below + 2; // filler + below-hint + bottom cap + status line
			if (y <= rows + padding) {
				if (event.type !== "click" || event.button !== "left") return undefined;
				return { handled: true, focus: true };
			}
			return super.handleMouse({ ...event, x: event.x - LEAD, y: forwardAutocompleteY(y, this.#filler, below), width: event.width - LEAD - PROMPT_INDENT });
		}
	}

	const stopTicker = () => {
		if (ticker) clearInterval(ticker);
		ticker = undefined;
	};

	pi.on("session_start", (_event, ctx) => {
		ctxRef = ctx;
		stopTicker(); // a new/fork/reload session must not inherit a running spinner ticker (F2)
		// Capture the concrete ui now: ctx.ui is a getter that throws after
		// runner.invalidate(), so shutdown cannot read it back from ctxRef.
		try { uiRef = ctx.hasUI ? ctx.ui : undefined; } catch { uiRef = undefined; }
		// a new or switched session starts without the last one's counts, rate and spinner
		Object.assign(git, { staged: 0, unstaged: 0, untracked: 0, last: 0 });
		stream.rate = 0;
		workingSince = undefined;
		if (ctx.hasUI && ctx.mode !== "rpc") {
			// Take pi-lens's below-editor widget and show its summary in the bar.
			// Install the wrapper once per ui object; re-point its handler at
			// this instance on every session_start (see lensHandler above).
			const ui = uiRef;
			if (!ui.__ompLens) {
				const orig = ui.setWidget.bind(ui);
				ui.__ompLensOrig = orig;
				ui.__ompLens = true;
				ui.setWidget = (key: string, content: any, options?: any) => {
					const handler = ui.__ompLensHandler;
					return handler ? handler(key, content, options, orig) : orig(key, content, options);
				};
			}
			ui.__ompLensHandler = lensHandler;
		}
		if (!ctx.hasUI || ctx.mode === "rpc") return;
		ctx.ui.setEditorComponent((tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) => {
			const editor = new OmpEditor(tui, theme, keybindings);
			const warn = (reason: string) => ctx.ui.notify(`omp: vim mode is off (${reason}); the prompt works like Pi's own editor`, "warning");
			if (editor.vimDisabledReason) warn(editor.vimDisabledReason);
			editor.onVimDisabled = warn;
			return editor;
		});
		ctx.ui.setFooter((tui, _theme, data) => {
			tuiRef = tui;
			footerData = data;
			const unsubscribe = data.onBranchChange(() => {
				void refreshGit(true);
				requestRender();
			});
			return {
				render(width: number): string[] {
					const statuses = [...data.getExtensionStatuses().entries()]
						.filter(([key]) => key !== LSP_STATUS_KEY)
						.map(([, s]) => stripAnsi(s).replace(/\s+/g, " ").trim())
						.filter(Boolean);
					if (statuses.length === 0) return [];
					return [truncateToWidth(` ${fg(STATUSES, statuses.join(G.dot))}`, width, G.ellipsis)];
				},
				invalidate() {},
				dispose: unsubscribe,
			};
		});
		void refreshGit(true);
		clearInterval(gitPoll);
		gitPoll = setInterval(() => void refreshGit(), 15000); // 15s idle poll; tool_execution_end still forces
		gitPoll.unref?.();
	});

	// The spinner runs until Pi settles: retries, compaction retries and queued follow-ups keep it going.
	pi.on("agent_start", () => {
		workingSince ??= Date.now();
		stopTicker();
		ticker = setInterval(requestRender, SCANNER_MS);
		ticker.unref?.();
	});
	pi.on("agent_settled", () => {
		workingSince = undefined;
		stopTicker();
		requestRender();
	});

	// tok/s is generation speed: the clock starts at the reply's first streamed token, so the
	// wait before it (queueing, prompt processing) is left out. Live from streamed characters
	// (~4 per token), then exact from the reply's output tokens. Reasoning that was not streamed
	// happened before the first token, so its tokens are left out too. A reply that streams in
	// under half a second is too short to time and keeps the previous rate.
	// One model request per turn (docs/extensions.md: turn_start precedes the request).
	pi.on("turn_start", () => {
		Object.assign(stream, { firstAt: 0, chars: 0, thinking: false });
	});
	pi.on("message_update", (event) => {
		const e = event.assistantMessageEvent;
		if (e?.type !== "text_delta" && e?.type !== "thinking_delta" && e?.type !== "toolcall_delta") return;
		const now = Date.now();
		stream.firstAt ||= now;
		if (e.type === "thinking_delta") stream.thinking = true;
		stream.chars += e.delta?.length ?? 0;
		const seconds = (now - stream.firstAt) / 1000;
		if (seconds >= 0.5) stream.rate = stream.chars / 4 / seconds;
	});
	pi.on("message_end", (event) => {
		if (event.message?.role !== "assistant" || !stream.firstAt) return;
		const seconds = (Date.now() - stream.firstAt) / 1000;
		const usage = event.message.usage;
		const hidden = stream.thinking ? 0 : (usage?.reasoning ?? 0);
		const tokens = (usage?.output ?? 0) - hidden;
		if (seconds >= 0.5 && tokens > 0) stream.rate = tokens / seconds;
		stream.firstAt = 0;
		requestRender();
	});

	pi.on("tool_execution_end", () => void refreshGit(true));
	pi.on("turn_end", requestRender);
	pi.on("model_select", () => {
		stream.rate = 0; // the last model's tok/s says nothing about this one
		requestRender();
	});
	pi.on("thinking_level_select", requestRender);
	pi.on("session_info_changed", requestRender);
	pi.on("session_shutdown", () => {
		tuiRef?.terminal?.write?.("\x1b[0 q"); // restore the terminal's default cursor shape
		stopTicker();
		clearInterval(gitPoll);
		disposeLensWidget();
		// Unwrap setWidget via the ui captured at session_start (ctx.ui
		// would throw here after invalidate). Neutralise the handler
		// first so no stale closure can fire between the two writes.
		const ui = uiRef;
		if (ui) {
			ui.__ompLensHandler = undefined;
			if (ui.__ompLensOrig) ui.setWidget = ui.__ompLensOrig;
			delete ui.__ompLens;
			delete ui.__ompLensOrig;
			delete ui.__ompLensHandler;
		}
		uiRef = undefined;
		ctxRef = undefined;
		tuiRef = undefined;
		footerData = undefined;
	});
}
