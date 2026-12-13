// Registers Magpie's router for direct Clef Flash classification.
// Pi only allows classifier models from extension registrations
// (models.json drops "type"), and only built-in providers carry a classify
// implementation, so the model is registered under the built-in "typesafe"
// provider (typesafe-system-one transport) with Magpie's base URL and key.
//
// Decisions uses the direct id cloudflare/@cf/cloudflare/clef-flash via the
// magpie-systemone provider (written by Magpie). This file keeps an
// equivalent typesafe-provider registration as a fallback. The old
// "cloudflare-jev/..." and "group/classifiers" ids are intentionally NOT
// re-registered here: the former is misrouted by the gateway, the latter
// hides which member answered. Clef Flash only, from now on.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export default function (pi) {
  const agentDir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  let magpie;
  try {
    magpie = JSON.parse(readFileSync(join(agentDir, "models.json"), "utf8")).providers?.magpie;
  } catch (error) {
    if (error?.code === "ENOENT") return;
    pi.on("session_start", (_event, ctx) =>
      ctx.ui.notify(`magpie-classifier: cannot read models.json: ${error.message}`, "warning"),
    );
    return;
  }
  const baseUrl = typeof magpie?.baseUrl === "string" ? magpie.baseUrl : undefined;
  if (!baseUrl) return;
  const apiKey = typeof magpie.apiKey === "string" && magpie.apiKey ? magpie.apiKey : undefined;
  pi.registerProvider("typesafe", {
    name: "TypeSafe",
    baseUrl,
    apiKey,
    api: "typesafe-system-one",
    models: [
      {
        id: "cloudflare/@cf/cloudflare/clef-flash",
        name: "Clef Flash · magpie",
        type: "classifier",
        api: "typesafe-system-one",
        baseUrl,
        input: ["text"],
        contextWindow: 24576,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      },
    ],
  });
}
