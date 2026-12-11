// Re-applies local PiG fixes to Pi plugins after a plugin update overwrites them.
// The patch list and the CLI are in patches.mjs.
import { applyPatches } from "./patches.mjs";

export default function (pi) {
  pi.on("session_start", async (_event, ctx) => {
    let report;
    try {
      report = applyPatches();
    } catch (error) {
      ctx.ui.notify(
        `pig-dir-patches failed: ${error instanceof Error ? error.message : String(error)}`,
        "error",
      );
      return;
    }
    const applied = report.filter((r) => r.status === "applied");
    const review = report.filter((r) => r.status === "needs-review");
    if (applied.length) {
      ctx.ui.notify(
        `Re-applied ${applied.length} local plugin patch(es) after an update (${[...new Set(applied.map((r) => r.pkg))].join(", ")}). Restart pig (pig -c) to load them.`,
        "warning",
      );
    }
    if (review.length) {
      ctx.ui.notify(
        `Plugin code changed and these local patches no longer fit: ${review.map((r) => r.id).join(", ")}. Run: node ~/.pig/agent/extensions/pig-dir-patches/patches.mjs --check`,
        "warning",
      );
    }
  });
}
