---
description: "Create exactly one conventional Git commit from working-tree changes."
argument-hint: "[commit_guidance]"
---

# f-commit

## Overview

Commit one purpose, with nothing else in it.

## Parameters

- **commit_guidance** (optional, default: ""): What to commit or how to word it.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined

## Steps

### 1. Choose the scope

Read the repository's commit rules and every change.

**Constraints:**

- You MUST read the commit rules in the repository's agent instructions. They win over this skill.
- You MUST run `git status`, `git diff`, `git diff --cached` and `git log --oneline -10`, and read untracked files. Report "Nothing to commit." if there is nothing.
- If the changes serve more than one purpose and **commit_guidance** names none, You MUST list the scopes with their files, ask which one to commit, and stage nothing.
- You MUST leave out secrets, generated files and personal files, and name them in the report.

### 2. Stage and check

Stage only the scope.

**Constraints:**

- You MUST stage by explicit path, or by hunk with `git add -p`, and unstage what does not belong with `git restore --staged`.
- You MUST NOT discard, reset, stash or check out a change because it belongs to the user.
- You MUST read `git diff --cached` and fix what `git diff --cached --check` reports.

### 3. Commit

Write a message that stays true.

**Constraints:**

- Unless the repository differs, You MUST write `type(scope): subject`, imperative, at most 72 characters. Add a body only for a reason that the diff cannot show. Add no co-author trailer or model attribution.
- You MUST NOT claim a test, fix or fact that the diff or the user does not show because the message is permanent.
- You MUST keep hooks on. If one fails, fix a cause inside the scope and commit again, else report `Blocked: <hook> failed: <summary>`.
- You MUST NOT amend, rebase or push unless asked because that rewrites or publishes history.

### 4. Report

Show what landed and what is left.

**Constraints:**

- You MUST run `git log -1 --stat` and `git status --short`, then report:
  ```
  Commit: <short hash> <subject>
  Files: <committed files>
  Remaining: <uncommitted changes, or "none">

  Next: /f-review, or /f-pr if it is reviewed.
  ```

## Examples

### Example 1: Two purposes

**Input:** "f-commit" with a cache fix and an unrelated deploy change

**Expected Behavior:** Stages nothing, lists both scopes and asks which one to commit.

## Troubleshooting

### A hook rewrote files

Read the changes, stage the ones in scope and commit again.

## Input

$@
