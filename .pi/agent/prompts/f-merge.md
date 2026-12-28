---
description: "Merge the pull requests that the user names, after checking that it is safe."
argument-hint: "<target> [admin]"
---

# f-merge

## Overview

Merge what the user names, and confirm that the base branch stays healthy.

## Parameters

- **target** (required): The pull requests to merge, in order.
- **admin** (optional, default: "false"): True only if the user says to use admin rights for these pull requests.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined

## Steps

### 1. Check

Decide whether each pull request is ready.

**Constraints:**

- You MUST read the state, base, checks, review decision and changed files of each pull request with `gh`. Stop on a `gh` error.
- You MUST NOT merge with failing or pending checks or requested changes because each one is an open problem. Report it with its link.
- For database migrations, authentication, secrets, payments, CI or deployment, You MUST name the risk and wait for a yes, unless the user already named that risk.

### 2. Merge

Use the repository's own rules.

**Constraints:**

- You MUST mark a draft ready, wait for its checks for at most 15 minutes, then merge the checked commit with the first allowed method of squash, merge and rebase. If checks are still pending, report it as waiting.
- If branch protection blocks the merge, You MUST report what is missing. Use `--admin` only if **admin** is true.
- For stacked pull requests, You MUST merge from the bottom, change the base of the next one, and wait for its checks. If it no longer shows only its own changes, stop and ask before a rebase because that rewrites its branch.

### 3. Confirm

Look at what landed.

**Constraints:**

- You MUST read the CI runs of the merge commit on the base branch, for at most 15 minutes.
- You MUST report each pull request as merged, waiting or blocked, with the state of the base branch. If the base broke, give the run, suggest a revert and wait.
- You MUST end with `Next:` and what is left: the blocked or waiting pull requests and what each needs, or `nothing`.

## Examples

### Example 1: A risky change

**Input:** "f-merge 42"

**Expected Behavior:** Finds a migration in PR 42, names the risk and merges after the user says yes.

## Troubleshooting

### No checks exist

Say so, and merge only after the user confirms.

## Input

$@
