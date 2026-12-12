---
name: advisor
description: >-
  Advisor mode. Consult a stronger (or different) model at key checkpoints:
  before major decisions, when stuck on an error, and before declaring a task
  done. Use when the user types /advisor, asks to turn the advisor on or off,
  picks an advisor model, or explicitly asks for a second opinion from a
  stronger or different model. Never enable it on your own. Also explains
  pi-advisor-flow setup, models, gates, budgets, privacy, and troubleshooting.
---

# Advisor

You are the main model. Advisor mode adds a second, stronger model that you consult at a few key points. The advisor gets your briefing (and the reconstructed conversation context), thinks hard, and returns a verdict with guidance. It does not edit files. You still do the work and make the final call.

In pi-advisor-flow terms: you are the **Executor**, the separate model is the **Advisor**, and you consult it with the `ask_advisor` tool (or `/advisor-manual` in the TUI). State lives in the global `advisor.json`; per-session state (budget, pending edits, follow-up cache) lives in the extension, not in project files.

## Commands

| Input | Action |
| --- | --- |
| `/advisor` | Enable the flow for this session (opens the model picker when no usable advisor is configured). With arguments: `/advisor executor=<ref> advisor=<ref>` or `/advisor contextMaxChars=<n>`. |
| `/advisor-models` | Choose the Executor, Advisor, optional fallback model, and reasoning levels. |
| `/advisor-settings` | Configure gates, budgets, privacy, context, and integrations. |
| `/advisor-manual [focus]` | Immediate second opinion now, via the TUI dialog. |
| `/advisor-stats` | Retained outcome adoption/validation ledger. |
| `/advisor-off` | Disable the Advisor tools (persistently, or for this session in session activation mode). |

`/advisor ask ...` and "get a second opinion on this" are one-off consults, not mode changes. `/advisor-manual` is the TUI equivalent of asking directly.

### Choosing the model

The Advisor is whatever `advisor` is configured to (see `/advisor-models`); it does not have to be the model you are chatting with, and same-model consultations are skipped by default to avoid redundant calls. The default in this fork is a frontier group model at `xhigh` effort with an optional fallback model for provider failures. Executor model changes are pins saved in config; they take effect when `/advisor` activates. If a consultation is skipped, check whether Executor and Advisor are the same provider/model.

To inspect or change settings through chat, use the `advisor_config` tool: read first, then a sparse update with only the requested keys, and wait for the user's confirmation. Model fields open the interactive picker; Jev classifier setup stays in `/advisor-settings`. Never edit `advisor.json` by hand.

## Checkpoints

Consult at these points and nowhere else. Each consult is a strong-model call with a budget (`advisorMaxCallsPerSession`); the value comes from using it selectively.

1. **Before a major decision.** Choosing between architectures or approaches; changes that are hard to reverse or have a wide blast radius (schema or data migrations, deleting or rewriting a module, public API or config format changes, dependency swaps, auth, payments, or other security-sensitive code); or a request ambiguous in a way that would change the work materially. Consult once you have a concrete plan and the options in hand, not before you understand the problem. One consult covers the plan; do not re-consult per file.
2. **When stuck.** The same error or failing test after two genuine fix attempts; behavior you cannot explain from the code; or when you are about to reach for a workaround: a retry loop, a `sleep`, a broad `try/except`, skipping a test, or disabling a check to get past something.
3. **Before declaring done.** Any task that changed logic or touched more than a couple of files: consult once before writing the final summary, and include what you verified and how. Skip for trivial edits (typos, comments, a one-line config change) and say so in one line. When files were edited since the last consult, the flow posts a one-time `[Advisor]` reminder at the end of the turn if you did not consult — run the pre-completion consult then, or answer in one line that the change was trivial or that you are waiting on the user.
4. **On request.** `/advisor-manual`, `/advisor ask ...`, or the user asks what the advisor thinks.

Do not consult for routine steps, for things you can verify yourself (run the test, read the code), or more than once per checkpoint. Do not invoke the Advisor merely because this skill was loaded.

Simple mode leaves voluntary `ask_advisor` consultations available while disabling automatic gates, budgets, and blocking. Automatic gates (plan, failure, completion, loop, Jev turn gate) fire only when the flow is active and the model is allowed; the loop gate is the only one that can block a tool action or session.

## How to consult

Build the briefing from `references/briefing-template.md`. Give the advisor everything it needs to disagree with you:

- The user's request verbatim, plus constraints or corrections they added later.
- What has happened so far, in order: what you investigated, decided, changed, tried, and ruled out.
- Relevant tool results verbatim: error messages, stack traces, test output, diffs. Trim unrelated noise and mark trims with `[...]`, but never paraphrase evidence.
- Current state: `git status --short`, `git diff --stat`, files you touched, anything half-done.
- Your specific questions, the options you see, and your current leaning with reasons.
- No secrets. Redact tokens, keys, and `.env` values.

Pass it to `ask_advisor`:

- `draft`: the briefing (concise, capped; claims in it are not verification evidence — treat it as your side of the story, and put verbatim evidence in the conversation where the advisor can see it).
- `question`: only for a genuinely specific assumption or trade-off. Omit it for a general review; the advisor already has the context.
- `gitContext: "full"`: when the review depends on the exact patch (completion review). Omitting `gitContext` defaults to `summary`; an explicit request is narrowed to the configured ceiling (`advisorGitContext`).
- `includeTrackedFiles`: only after the advisor names the path, unless executor handoff is enabled in settings. Exact repository-relative paths; do not guess.
- `followUpTo` + `question`: to continue an earlier answer (fresh context still needs a fresh consult).

The advisor is tool-less: it sees the reconstructed conversation, the git context level you allowed, and any files attached. It cannot browse the repository itself, so attach or quote what it must verify, and expect citations only where the evidence carries them.

## Act on the verdict

The advisor replies with a verdict first line:

- `Verdict: proceed` — go.
- `Verdict: proceed with changes` — make the recommended changes unless they conflict with the user's instructions or facts you have verified. Say which you skipped and why.
- `Verdict: stop` — do not continue with the plan. Rethink, or bring the disagreement to the user if it is a product or scope question.
- `Verdict: sound` — nothing material to change; proceed and finish.

Then Why / Recommendations / Risks / Answers / Confidence follow. If the advisor asks for something it needs, provide it once (a follow-up with `followUpTo`, or a fresh consult with the attachment). Do not ping-pong.

You are accountable for the result. The advisor is a strong second opinion, not an authority. If it is wrong about the codebase, show it the evidence once, or overrule it and tell the user why.

Report each consult to the user in one or two lines: `Advisor (<model>): <verdict>. <One-line summary>. <What you did about it.>` Keep the advisor's full response out of the chat unless the user asks; completed consults are also appended to `~/.pi/agent/advisor-log.md`.

## Guardrails

- The advisor never edits files and never does the task; you keep doing the work.
- Never loop on the advisor: at most one follow-up per checkpoint.
- If the advisor is unavailable, skipped (same model), or the budget is exhausted, say so once and continue without it. `/advisor-manual` remains the direct path.
- Privacy: settings are global. Git context defaults to `summary`; tracked/untracked file bodies and secret redaction follow `/advisor-settings`. Never copy excluded tool output, secrets, or unconsented file bodies into `draft` or `question`. Read `../../docs/privacy.md` before answering detailed privacy questions, and `../../docs/configuration.md` for exact settings.

## Troubleshooting

- Skipped consult: Executor and Advisor are the same provider/model (skipped by default), budget exhausted, or the model is not whitelisted. Check `/advisor-models` and `/advisor-settings`.
- Automatic reviews do not run: check Simple mode, that advisor tools are enabled, the relevant gate setting, and (for the Jev turn gate) that a classifier is selected.
- `/advisor` asks for a model: no available Advisor is configured; choose one rather than assuming a default.
