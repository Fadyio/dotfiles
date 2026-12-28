---
description: "Write or repair code so that a person understands it on the first read, and prove that it works."
argument-hint: "<work>"
---

# f-impl

## Overview

Change the code to match a plan, or to fix problems that a review, CI or a pull request found. `f-plan` designs and `f-review` judges by the code rules in Step 2.

## Parameters

- **work** (required): An exact edit, an agreed plan, its name under `f-plans/` in the Git common directory, or problems to fix: a review, a CI failure or pull request comments. A ticket or idea without a plan is not enough; suggest `f-plan`.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined

## Steps

### 1. Prepare the checkout

Work on the right branch without touching the user's other work.

**Constraints:**

- To continue or fix a change, You MUST work on its branch at the latest commit. Otherwise create a branch, with the plan's name in its name, from the freshly fetched default branch, or from the base that the plan names.
- You MUST use the worktree that the branch already has. Otherwise add one at `<checkout>-<branch>` if the checkout holds other work or the caller asks for one.
- You MUST NOT stash, reset, move or discard changes that you did not make because they belong to the user.

### 2. Learn the code rules

Correct first, then clear. Length is not a goal. The rules cover code and tests.

**Constraints:**

- You MUST follow the repository's rules, then the best nearby code, then the language's idioms.
- You MUST reuse what the repository, its dependencies or the standard library provide if every requirement still holds and the result is at least as clear. If it falls short, extend it where that stays clear, else write new code. Report any difference in behavior.
- You MUST put behavior in the module that owns it, and fix a cause where it starts.
- You MUST settle types and public signatures before logic. Name a type for values that travel together, and for a domain value that has rules or is easy to confuse with another.
- You MUST make different outcomes distinct in the way the language does it. Give each meaning its own value instead of one null, boolean or string for two.
- You MUST pass in dependencies that do I/O or keep time. Validate data where it enters, then trust its type.
- You MUST prefer a straight-line flow in one function, with blank lines between steps, to nested or clever expressions. Extract code that is reused, that hides a detail, or that reads more easily under its own name.
- You MUST use plain names that say what a thing is or does, with units.
- You MUST NOT add an option, layer, fallback, file or cleanup that the task does not need because people must maintain it. Clear and complete matters more than few lines.
- You MUST comment only a reason that the code cannot show, as short as the reason allows. Keep the documentation that the repository expects on public names.
- You MUST test only what a caller can observe. Each test catches a break that no other test catches. Extend an existing test where one fits.

### 3. Build

Work in the order of the plan's Steps.

**Constraints:**

- You MUST read the repository's instructions and the nearest similar code before the first edit.
- You MUST write one behavior and see it work before you start the next.
- You MUST stop and report if the plan does not fit the code, or the work needs behavior outside it.
- You MUST check a reported problem against the plan and the earlier behavior before you change anything. If it is wrong, keep the code and say why with evidence. Otherwise fix it at its cause and wherever else this change repeats it. For a pull request, read the reviews, the conversation and the unresolved inline threads.

### 4. Verify

Show that the change works.

**Constraints:**

- You MUST reread the whole diff against the code rules, and remove leftovers.
- You MUST see each new test fail when its behavior is broken, then restore the code.
- You MUST run the Proof of the plan, if there is one, and the checks that CI runs before a merge. Name each one that cannot run here.
- You MUST NOT weaken or skip a check because a pass must mean what CI means.
- You MUST report what changed, what each check and the Proof showed, and each departure from the plan. Leave the change uncommitted and post nothing.
- You MUST end with `Next: /f-commit, then /f-review.`

## Examples

### Example 1: Build a plan

**Input:** "f-impl eng-7"

**Expected Behavior:** Sets the client's retry option, sees the test fail without it, runs the Proof and leaves the change uncommitted.

### Example 2: Fix comments

**Input:** "f-impl fix the comments on PR 42"

**Expected Behavior:** Fixes two valid comments on that branch, explains why the third is wrong and posts nothing.

## Troubleshooting

### A size limit forces dense code

Split the code only where a natural part exists. Otherwise keep it clear and report the limit.

## Input

$@
