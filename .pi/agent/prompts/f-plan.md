---
description: "Design a change from evidence and save the plan."
argument-hint: "<task>"
---

# f-plan

## Overview

Design the clearest change that meets a task with nothing extra, and save the plan. Change no other file.

## Parameters

- **task** (required): What must change, as a request or a ticket ID. A ticket ID alone is enough.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined

## Steps

### 1. Check the need

Read the request and confirm that the work is needed.

**Constraints:**

- You MUST read a named ticket with all its comments. The newest decision wins.
- You MUST treat the outcome and its limits as requirements, and a suggested mechanism as a proposal to check.
- You MUST search the code, branches and pull requests for the same work. Stop with the link if it is finished or another person has it open.
- For a defect, You MUST show the cause with a reproduction, log, query or failing run. Stop if it no longer occurs. Without evidence, call the cause unproven.

### 2. Design the change

Settle the shape before the details.

**Constraints:**

- You MUST design by the code rules in Step 2 of `~/.pi/agent/prompts/f-impl.md` (the /f-impl template; read the file and skip its Input section).
- You MUST trace the nearest similar behavior before you design.
- You MUST look for existing code that does the job, or that can be extended to do it, before you design new code, even when the ticket suggests new code. Record any difference in behavior under Open points.
- You MUST check assumptions with your tools. For a detail that stays open, choose the reversible option that changes the least behavior.

### 3. Save the plan

Write `<git common directory>/f-plans/<name>/plan.md`, where the directory comes from `git rev-parse --path-format=absolute --git-common-dir` and the name is the lowercase ticket ID or a short slug.

**Constraints:**

- You MUST write these headings so that a reader who sees only this file can build the change:
  - Goal: the outcome, the evidence for the cause of a defect, and the base branch if it is not the default
  - Requirements: every stated value, limit, condition and name, with the ticket link
  - Design: the owning module, changed types and public signatures as code, existing code to reuse, and any real alternative with the reason against it
  - Steps: observable behaviors in build order, each with its files
  - Tests: each with the break that only it catches
  - Proof: what to run outside the tests and what it must show, in a place that is not production
  - Decisions: what the user chose, in their words
  - Open points: your choices, risks and unproven claims
- For a rename, removal or migration, You MUST add to Proof a search that finds nothing at the end.

### 4. Show the design

The user corrects the design before anyone builds it.

**Constraints:**

- You MUST show the Goal, Design, changed files, Open points and plan path on one screen, and end with `Next: /f-reify <name> to go on to a pull request, /f-impl <name> to only build it, or correct the design.`
- If the user corrects the design, You MUST change the plan and write the correction under Decisions.

## Examples

### Example 1: A ticket that suggests a mechanism

**Input:** "ENG-7", which asks for a retry helper in one task

**Expected Behavior:** Plans to set the shared client's existing retry option, and shows the helper as the rejected alternative.

## Troubleshooting

### The ticket cannot be read

Unless the request states the work itself, name the missing access and stop.

## Input

$@
