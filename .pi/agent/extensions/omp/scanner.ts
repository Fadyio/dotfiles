// opencode's working scanner: a block head sweeps right, holds, sweeps back,
// holds, with a fading trail. Ported from opencode
// packages/cli-rs/crates/ui/src/motion/scanner.rs (Blocks style, the options
// its prompt passes). Pure (no Pi imports) so it runs under plain node tests.

const WIDTH = 8;
const HOLD_START = 30;
const HOLD_END = 9;
const TRAIL = 6;
const INACTIVE = 0.6;
const MIN_ALPHA = 0.3;
/** Frames in one full cycle. */
export const SCANNER_FRAMES = WIDTH + HOLD_END + (WIDTH - 1) + HOLD_START;

type Phase = { holding: boolean; progress: number; total: number };

function stateAt(frame: number): { position: number; forward: boolean; phase: Phase } {
	const back = WIDTH - 1;
	if (frame < WIDTH) return { position: frame, forward: true, phase: { holding: false, progress: frame, total: WIDTH } };
	if (frame < WIDTH + HOLD_END) return { position: WIDTH - 1, forward: true, phase: { holding: true, progress: frame - WIDTH, total: HOLD_END } };
	if (frame < WIDTH + HOLD_END + back) {
		const i = frame - WIDTH - HOLD_END;
		return { position: WIDTH - 2 - i, forward: false, phase: { holding: false, progress: i, total: back } };
	}
	return { position: 0, forward: false, phase: { holding: true, progress: frame - WIDTH - HOLD_END - back, total: HOLD_START } };
}

/** 0 at the head, the distance behind it along the trail, or -1 when unlit. */
function colorIndex(s: ReturnType<typeof stateAt>, cell: number): number {
	const d = s.forward ? s.position - cell : cell - s.position;
	if (s.phase.holding) return d + s.phase.progress;
	if (d > 0 && d < TRAIL) return d;
	return d === 0 ? 0 : -1;
}

/** Fade of the unlit cells: out during the holds, back in while the head moves. */
function fade({ phase }: ReturnType<typeof stateAt>): number {
	if (phase.total <= 0) return 1;
	if (phase.holding) return Math.max(MIN_ALPHA, 1 - Math.min(1, phase.progress / phase.total) * (1 - MIN_ALPHA));
	return MIN_ALPHA + Math.min(1, phase.progress / Math.max(1, phase.total - 1)) * (1 - MIN_ALPHA);
}

const channels = (hex: string) => {
	const n = Number.parseInt(hex.slice(1), 16);
	return [n >> 16, (n >> 8) & 255, n & 255] as const;
};

/** `color` at `alpha` over `bg`, brightened by `gain`: terminals have no alpha, so blend here. */
function blend(color: string, bg: string, alpha: number, gain = 1): string {
	const c = channels(color);
	const b = channels(bg);
	const mix = (i: 0 | 1 | 2) => Math.round(b[i] + (Math.min(255, c[i] * gain) - b[i]) * alpha);
	return `\x1b[38;2;${mix(0)};${mix(1)};${mix(2)}m`;
}

/** Trail cell look: full head, a slight bloom behind it, then exponential decay. */
function trailColor(step: number, color: string, bg: string): string {
	if (step === 0) return blend(color, bg, 1);
	if (step === 1) return blend(color, bg, 0.9, 1.15);
	return blend(color, bg, 0.65 ** (step - 1));
}

/** One frame of the scanner in `color` on background `bg` (both #rrggbb). */
export function scannerFrame(frame: number, color: string, bg: string): string {
	const s = stateAt(((frame % SCANNER_FRAMES) + SCANNER_FRAMES) % SCANNER_FRAMES);
	let out = "";
	for (let cell = 0; cell < WIDTH; cell++) {
		const i = colorIndex(s, cell);
		const lit = i >= 0 && i < TRAIL;
		out += lit ? `${trailColor(i, color, bg)}■` : `${blend(color, bg, INACTIVE * fade(s))}⬝`;
	}
	return `${out}\x1b[39m`;
}
