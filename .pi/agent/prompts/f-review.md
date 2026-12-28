---
description: "Judge a change with fresh eyes and report what must be fixed."
argument-hint: "[target] [plan]"
---

# f-review

## Overview

Judge a change without the reasoning of its author. A blocker must be worth another round of work. Everything else is a note.

## Parameters

- **target** (optional, default: "uncommitted changes and the branch diff"): The path, pull request, branch or range to review.
- **plan** (optional, default: "the plan under f-plans/ in the Git common directory whose name is in the branch name, if there is one"): The plan file or issue that says what the change must do.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined

## Steps

### 1. Get fresh eyes

A reviewer who knows the author's reasons tends to agree with them.

**Constraints:**

- If this conversation wrote, planned or discussed the change, You MUST start a fresh `delegate` subagent (subagent tool, `context: "fresh"`) and return its report unchanged.
- You MUST tell the subagent only to follow `~/.pi/agent/prompts/f-review.md` (the /f-review template; read the file and skip its Input section), the checkout, the target, the base commit, the plan path, the user's own words about the goal and what it needs to run here.
- You MUST NOT add a summary, an opinion or a report from the author because they steer the review.

### 2. Understand the change

Read the change in its context.

**Constraints:**

- You MUST compare with the start of a named range, else with the merge base of the pull request's base, else of the base that the plan names, else of the remote default branch. If nothing changed, say so and give no verdict.
- You MUST include uncommitted and untracked files only if the target is the current checkout. For another branch or pull request, work in a temporary worktree of its head.
- If the user named a target, You MUST write only notes about code outside it.
- If an earlier `review.md` is beside the plan, You MUST check that each blocker which this range claims to fix is fixed.
- You MUST read the callers, the nearest similar code, the tests and the repository's instructions.
- You MUST judge by the code rules in Step 2 of `~/.pi/agent/prompts/f-impl.md` (the /f-impl template; read the file and skip its Input section).
- You MUST run the affected tests and the Proof of the plan yourself, and break the new behavior once in a copy in a new `mktemp -d` directory to see a new test fail. Say what could not run.

### 3. Sort the problems

Look only at what this change adds or makes worse.

**Constraints:**

- You MUST block on a wrong result, a missed requirement, a security hole or data loss that a real caller can reach. Name the caller and the input.
- You MUST block on code that this change adds and that no requirement needs, even if the plan asks for it.
- You MUST block on code that this change adds although existing code, as it is or extended, meets every requirement and is at least as clear. State any difference in behavior.
- If Decisions shows that the user chose the code over an alternative, You MUST make it a note.
- Without a stated goal, You MUST NOT judge whether the feature itself is needed because only the user knows the goal.
- You MUST block on code that a person cannot follow in one pass, and on a name that misleads or that a reader must look up elsewhere to understand. Quote it, name the broken code rule and show the clearer version.
- You MUST block on a test that catches no distinct break, and on risky new behavior without a test.
- You MUST make everything else a note, at most three: a state that nothing produces, an equal alternative, a matter of taste in names or order.
- You MUST check each blocker and its fix against the code and the requirements again, and drop guesses and what the repository's tools enforce.

### 4. Report

Say what must change before this ships.

**Constraints:**

- You MUST give the reviewed commit, then the numbered blockers, worst first, each with place, evidence and the clearest correct fix, then what you ran and what it showed, then the notes. No blocker is a good result.
- You MUST end the report with `Verdict: ship` or `Verdict: fix <numbers>`, and the reply with `Next: /f-pr` or `Next: /f-impl with these blockers`. If a plan file exists, also append the report to `review.md` beside it.
- You MUST NOT edit the change or post comments because the author fixes it and the user speaks for themselves.

## Examples

### Example 1: Dense but correct code

**Input:** "f-review"

**Expected Behavior:** Finds no bug, but blocks on a nested expression and shows it as three plain statements.

## Troubleshooting

### The subagent cannot save the report

Some tools block a subagent from writing inside `.git`. Save its report to `review.md` beside the plan yourself, unchanged.

## Input

$@
