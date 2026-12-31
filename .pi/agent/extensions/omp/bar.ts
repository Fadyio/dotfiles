// The context bar and its gradient. Pure (no Pi imports) so omp/parse.test.ts
// can run it under plain node. footer.ts imports from here.

const M = {
	separator: "#585870",
	green: "#9ee77a",
	yellow: "#e5c07b",
	peach: "#f5a742",
	red: "#ef6c6c",
};

const rgb = (hex: string) => {
	const n = Number.parseInt(hex.slice(1), 16);
	return `${n >> 16};${(n >> 8) & 255};${n & 255}`;
};
const fg = (hex: string, s: string) => `\x1b[38;2;${rgb(hex)}m${s}\x1b[39m`;

// Context bar: 8 cells. Empty cells are a thin gray ─ line with no background
// color (Rex draws ░ shades and background cells as solid dark blocks); filled
// cells are left-eighth blocks colored by their position on the gradient.
const CTX_EIGHTHS = ["", "▏", "▎", "▍", "▌", "▋", "▊", "▉", "█"];
// Fill color by position along the bar: green, then yellow at half, orange at
// three quarters, red at the end, blended between the stops.
const CTX_STOPS: [number, string][] = [[0, M.green], [0.5, M.yellow], [0.75, M.peach], [1, M.red]];
export function gradientAt(t: number): string {
	const x = Math.max(0, Math.min(1, t));
	let i = 1;
	while (i < CTX_STOPS.length - 1 && x > CTX_STOPS[i]![0]) i++;
	const [p0, c0] = CTX_STOPS[i - 1]!;
	const [p1, c1] = CTX_STOPS[i]!;
	const f = (x - p0) / (p1 - p0);
	const a = Number.parseInt(c0.slice(1), 16);
	const b = Number.parseInt(c1.slice(1), 16);
	const mix = (shift: number) => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * f);
	return `#${((mix(16) << 16) | (mix(8) << 8) | mix(0)).toString(16).padStart(6, "0")}`;
}
/** Pi's footer token format (1.2k, 35k, 1.5M), without a trailing ".0" (1M, not 1.0M). */
export function formatTokens(count: number): string {
	if (!Number.isFinite(count)) return "?";
	if (count < 1000) return `${Math.round(count)}`;
	if (count < 10_000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
	if (count < 1_000_000) return `${Math.round(count / 1000)}k`;
	if (count < 10_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
	return `${Math.round(count / 1_000_000)}M`;
}

/** $1.48 at or above $1, $0.042 down to a cent, then two significant digits ($0.000029) so cheap replies still move it. */
export function formatCost(cost: number): string {
	if (!Number.isFinite(cost)) return "?";
	if (cost >= 1) return `$${cost.toFixed(2)}`;
	if (cost >= 0.01 || cost <= 0) return `$${cost.toFixed(3)}`;
	const decimals = Math.min(8, 1 - Math.floor(Math.log10(cost)));
	return `$${cost.toFixed(decimals)}`;
}

export function contextBar(percent: number): string {
	const cells = 8;
	const raw = Math.round(Math.max(0, Math.min(100, percent)) / 100 * cells * 8);
	const totalEighths = percent > 0 ? Math.max(1, raw) : 0; // 0.4% still shows a sliver
	const full = Math.floor(totalEighths / 8);
	const rem = totalEighths % 8;
	let out = "";
	for (let i = 0; i < cells; i++) {
		const color = gradientAt((i + 0.5) / cells);
		if (i < full) out += fg(color, "█");
		else if (i === full && rem > 0) out += fg(color, CTX_EIGHTHS[rem]!);
		else out += fg(M.separator, "─");
	}
	return out;
}
