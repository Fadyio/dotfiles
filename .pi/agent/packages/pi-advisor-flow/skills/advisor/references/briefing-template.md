# Advisor briefing

Pass this structure in the `draft` argument of `ask_advisor`. Fill every section. Quote evidence verbatim; summarize only narrative. Redact secrets. The draft is capped, so keep it concise — the advisor also receives the reconstructed conversation context, which is where verbatim tool output belongs. Mark trims with `[...]`.

```markdown
## Checkpoint

<major decision | stuck | pre-completion | on request> — <one line on why now>

## User's request

<the original request, verbatim>

<later constraints or corrections from the user, verbatim, in order>

## What has happened so far

<chronological and compact: what you investigated, decided, changed, tried, and ruled out, with the reason for each>

## Evidence

<verbatim tool output relevant to this checkpoint: errors, stack traces, test output, command output, the relevant diff hunks. Trim unrelated noise and mark trims with [...]>

## Current state

<git status --short and git diff --stat output; files touched; anything half-done>

## Questions for the advisor

1. <specific question>
2. ...

<For a decision: the options with the tradeoffs as you see them, and your current leaning with reasons.
For stuck: what you expected vs. what you observed, and the hypotheses you have ruled out.
For pre-completion: what you verified and how, and what you did not verify.>

## What I need back

<for example: "a verdict and the single best next step", "confirm or refute hypothesis 2", "anything I missed before I call this done">
```

## What to attach

- `gitContext: "full"` when the reply must judge the exact patch (pre-completion reviews); omitting it defaults to `summary`, and explicit requests are narrowed to the configured ceiling (`advisorGitContext`).
- `includeTrackedFiles` for the specific files the briefing names, after the advisor asks for them by exact path (or on the first consult when executor handoff is enabled in settings).

The advisor is tool-less: it cannot open files itself. If a claim depends on file contents, quote them or attach them. Uncited `file:line` references are guesses, not evidence.
