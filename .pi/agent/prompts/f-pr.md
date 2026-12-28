---
description: "Create or update the current branch's pull request, then report it."
argument-hint: "[pr_guidance] [ready]"
---

# f-pr

## Overview

Give a reviewer one short, true description of what changed, why, for which ticket, and how it was proven.

## Parameters

- **pr_guidance** (optional, default: ""): Wording, base branch, ticket, or results to include.
- **ready** (optional, default: "false"): True only if the request asks for a pull request that is not a draft.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined

## Steps

### 1. Prepare the branch

Get all of this work onto the remote branch.

**Constraints:**

- You MUST use the base of the open pull request, else the base that **pr_guidance** names, else the default branch. Fetch it and compare with the remote's copy of it.
- If HEAD is detached or on the base, You MUST stop and report `Blocked: no feature branch.`
- Unless the caller gives results for this code, You MUST run the relevant tests and report failures.
- You MUST commit the rest of this work by `~/.pi/agent/prompts/f-commit.md` (the /f-commit template; read the file and skip its Input section). Relay its question or block and stop.
- You MUST push with `git push -u <remote> HEAD`, to the remote that the branch tracks, else the one that holds the base. You MUST NOT force-push or rewrite commits unless asked because that can destroy remote work.

### 2. Write the title and body

Say what the diff cannot say.

**Constraints:**

- If CI enforces a format, You MUST follow it and keep these rules inside it.
- You MUST write a title of at most 72 characters, and a body of bullets of one short sentence each: one to three on what changed and why, one for the ticket, and one for each design choice, proof result and rejected review finding that the caller gives. Use no em dashes or semicolons.
- You MUST take the ticket from the guidance, branch, commits or old body, such as `- Closes ENG-12.` If there is none, report `Ticket: none found`.
- When updating, You MUST keep the author's own notes and HTML comments word for word. Order the body as bullets, notes, HTML comments. Add no model attribution.

### 3. Create or update

Use one pull request for the branch.

**Constraints:**

- You MUST look with `gh pr list --head <branch> --state all --json number,state,url,isDraft,body,title`. If only closed or merged ones exist, list them and ask before you create another.
- You MUST create a draft unless **ready** is true, and send the body with `--body-file`.
- Before an update, You MUST save the old body in a new file from `mktemp`.
- You MUST NOT merge, close, reopen or change the draft state unless asked because that signals something to reviewers.

### 4. Report

Read back what GitHub shows.

**Constraints:**

- You MUST read the pull request and its checks with `gh`, confirm the body, and report:
  ```
  PR: <url>
  Title: <title>
  Branches: <head> -> <base>
  Draft: yes|no
  CI: passing | failing: <names> | pending | no checks
  Tests: <command and result>

  Next: /f-merge <number> when it is reviewed and green.
  ```
- You MUST add the old body path after an update, and the missing ticket where that applies.

## Examples

### Example 1: Ready pull request

**Input:** "f-pr ready for review" on branch `ops-7-retry`

**Expected Behavior:** Pushes, creates a pull request that is not a draft and names OPS-7, and reports it.

## Troubleshooting

### gh is not logged in

Stop and report `Blocked: run gh auth login.`

## Input

$@
