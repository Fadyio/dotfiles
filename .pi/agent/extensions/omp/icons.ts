// Glyphs for the omp footer and tool renderers. Nerd Font private-use icons
// (the terminal ships JetBrainsMono Nerd Font, so these are present).
import type { ThemeColor } from "@earendil-works/pi-coding-agent";

export const G = {
	model: "\u{EC19}",
	folder: "\u{F115}",
	branch: "\u{F126}",
	context: "\u{F029A}", // md-gauge (E70F was dev-windows)
	rate: "\u{F0E4}",
	code: "\u{F121}",
	dot: " · ",
	ellipsis: "…",
};

export const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

// ── file icons ───────────────────────────────────────────────────────
// `token` is a Pi theme color token (mapped to opencode colors in
// themes/omp-opencode.json); folders render blue (accent) and bold at call sites.

interface FileIcon {
	icon: string;
	token: ThemeColor;
}

const DIR_ICON: FileIcon = { icon: "\u{F115}", token: "accent" }; // folder-open
const FILE_ICON: FileIcon = { icon: "\u{F15B}", token: "dim" }; // file-o

const byName: Record<string, FileIcon> = {
	".gitignore": { icon: "\u{F1D3}", token: "warning" }, // fa-git
	".gitmodules": { icon: "\u{F1D3}", token: "warning" },
	".gitattributes": { icon: "\u{F1D3}", token: "warning" },
	"dockerfile": { icon: "\u{F21A}", token: "accent" }, // fa-ship
	"license": { icon: "\u{F24E}", token: "muted" }, // fa-balance-scale
	"licence": { icon: "\u{F24E}", token: "muted" },
	"copying": { icon: "\u{F24E}", token: "muted" },
	"package.json": { icon: "\u{F3D3}", token: "success" }, // fa-node-js
	"package-lock.json": { icon: "\u{F023}", token: "muted" }, // fa-lock
	"yarn.lock": { icon: "\u{F023}", token: "muted" },
	"cargo.lock": { icon: "\u{F023}", token: "muted" },
	"go.sum": { icon: "\u{F023}", token: "muted" },
	"gemfile.lock": { icon: "\u{F023}", token: "muted" },
	"pnpm-lock.yaml": { icon: "\u{F023}", token: "muted" },
	"readme.md": { icon: "\u{F02D}", token: "accent" }, // fa-book
	"makefile": { icon: "\u{F013}", token: "warning" }, // fa-gear
	"justfile": { icon: "\u{F013}", token: "warning" },
	"cmakelists.txt": { icon: "\u{F013}", token: "warning" },
	".env": { icon: "\u{F084}", token: "warning" }, // fa-key
	".DS_Store": { icon: "\u{F15B}", token: "dim" },
};

const lockIcon: FileIcon = { icon: "\u{F023}", token: "muted" };

const byExt: Record<string, FileIcon> = {
	ts: { icon: "\u{F06E6}", token: "accent" }, // nf-md-language-typescript
	tsx: { icon: "\u{F06E6}", token: "accent" },
	mts: { icon: "\u{F06E6}", token: "accent" },
	cts: { icon: "\u{F06E6}", token: "accent" },
	js: { icon: "\u{F031E}", token: "warning" }, // nf-md-language-javascript
	jsx: { icon: "\u{F031E}", token: "warning" },
	mjs: { icon: "\u{F031E}", token: "warning" },
	cjs: { icon: "\u{F031E}", token: "warning" },
	json: { icon: "\u{F0626}", token: "warning" }, // nf-md-code-json
	jsonc: { icon: "\u{F0626}", token: "warning" },
	json5: { icon: "\u{F0626}", token: "warning" },
	md: { icon: "\u{F0219}", token: "accent" }, // nf-md-language-markdown
	markdown: { icon: "\u{F0219}", token: "accent" },
	mdx: { icon: "\u{F0219}", token: "accent" },
	py: { icon: "\u{F0320}", token: "accent" }, // nf-md-language-python
	pyw: { icon: "\u{F0320}", token: "accent" },
	sh: { icon: "\u{F0493}", token: "success" }, // nf-md-console
	bash: { icon: "\u{F0493}", token: "success" },
	zsh: { icon: "\u{F0493}", token: "success" },
	fish: { icon: "\u{F0493}", token: "success" },
	toml: { icon: "\u{F013}", token: "warning" }, // fa-gear
	yaml: { icon: "\u{F121}", token: "muted" }, // fa-code
	yml: { icon: "\u{F121}", token: "muted" },
	lock: lockIcon,
	html: { icon: "\u{F13B}", token: "error" }, // fa-html5
	htm: { icon: "\u{F13B}", token: "error" },
	css: { icon: "\u{F13C}", token: "accent" }, // fa-css3
	scss: { icon: "\u{F13C}", token: "accent" },
	sass: { icon: "\u{F13C}", token: "accent" },
	less: { icon: "\u{F13C}", token: "accent" },
	rs: { icon: "\u{E7A8}", token: "warning" }, // nf-dev-rust
	go: { icon: "\u{F0E7}", token: "accent" }, // fa-bolt
	java: { icon: "\u{F0F4}", token: "warning" }, // fa-coffee
	c: { icon: "\u{F121}", token: "muted" },
	h: { icon: "\u{F121}", token: "muted" },
	cpp: { icon: "\u{F121}", token: "muted" },
	cc: { icon: "\u{F121}", token: "muted" },
	hpp: { icon: "\u{F121}", token: "muted" },
	vue: { icon: "\u{F121}", token: "success" },
	svelte: { icon: "\u{F121}", token: "error" },
	rb: { icon: "\u{F0E7}", token: "error" },
	php: { icon: "\u{F0E7}", token: "accent" },
	lua: { icon: "\u{F121}", token: "accent" },
	sql: { icon: "\u{F1C0}", token: "warning" }, // fa-database
	png: { icon: "\u{F1C5}", token: "syntaxType" }, // fa-image
	jpg: { icon: "\u{F1C5}", token: "syntaxType" },
	jpeg: { icon: "\u{F1C5}", token: "syntaxType" },
	gif: { icon: "\u{F1C5}", token: "syntaxType" },
	webp: { icon: "\u{F1C5}", token: "syntaxType" },
	svg: { icon: "\u{F1C5}", token: "syntaxType" },
	ico: { icon: "\u{F1C5}", token: "syntaxType" },
	mp3: { icon: "\u{F1C7}", token: "syntaxType" }, // fa-music
	wav: { icon: "\u{F1C7}", token: "syntaxType" },
	flac: { icon: "\u{F1C7}", token: "syntaxType" },
	mp4: { icon: "\u{F1C8}", token: "syntaxType" }, // fa-video-camera
	mov: { icon: "\u{F1C8}", token: "syntaxType" },
	zip: { icon: "\u{F1C6}", token: "warning" }, // fa-archive
	tar: { icon: "\u{F1C6}", token: "warning" },
	gz: { icon: "\u{F1C6}", token: "warning" },
	pdf: { icon: "\u{F1C1}", token: "error" }, // fa-file-pdf-o
	env: { icon: "\u{F084}", token: "warning" },
	txt: { icon: "\u{F0F6}", token: "muted" }, // fa-file-text-o
	log: { icon: "\u{F0F6}", token: "muted" },
	diff: { icon: "\u{F121}", token: "success" },
	patch: { icon: "\u{F121}", token: "success" },
};

export function fileIcon(name: string, isDir: boolean): FileIcon {
	if (isDir) return DIR_ICON;
	const base = name.split(/[\\/]/).pop() ?? name;
	const byLowerName = byName[base] ?? byName[base.toLowerCase()];
	if (byLowerName) return byLowerName;
	if (/^license/i.test(base)) return byName.license!;
	const dot = base.lastIndexOf(".");
	if (dot > 0) {
		const ext = byExt[base.slice(dot + 1).toLowerCase()];
		if (ext) return ext;
	}
	return FILE_ICON;
}
