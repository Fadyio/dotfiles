// Registers Magpie's Cloudflare-Jev classifier gateway as a Pi classifier
// model. Magpie serves POST /v1/systemone; PiG only allows classifier models
// from extension registrations (models.json drops "type"), and only built-in
// providers carry a classify implementation, so the model is registered
// under the built-in "typesafe" provider (typesafe-system-one transport)
// with Magpie's base URL and key.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export default function (pi) {
  const agentDir = process.env.PIG_CODING_AGENT_DIR || join(homedir(), ".pig", "agent");
  let baseUrl;
  let apiKey;
  try {
    const magpie = JSON.parse(readFileSync(join(agentDir, "models.json"), "utf8")).providers?.magpie;
    if (magpie?.baseUrl) baseUrl = magpie.baseUrl;
    if (magpie?.apiKey && !magpie.apiKey.startsWith("$")) apiKey = magpie.apiKey;
  } catch {
    return; // No Magpie provider configured; nothing to register.
  }
  if (!baseUrl) return;
  pi.registerProvider("typesafe", {
    name: "TypeSafe",
    baseUrl,
    apiKey,
    api: "typesafe-system-one",
    models: [
      {
        id: "cloudflare-jev/@cf/cloudflare/clef-flash",
        name: "Clef Flash · magpie",
        type: "classifier",
        api: "typesafe-system-one",
        baseUrl,
        input: ["text"],
        contextWindow: 24576,
      },
    ],
  });
}
