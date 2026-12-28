---
description: "Create or update one short ticket (What, Why, Work, Verify) in the issue tracker."
argument-hint: "<problem> <team> [tracker] [details]"
---

# f-ticket

## Overview

File one issue that a person can read in a minute and an agent can build from.

## Parameters

- **problem** (required): The problem or outcome, or the change to a named issue.
- **team** (required): The team or project key, only if named or carried by a named issue, as `ENG-12` gives `ENG`.
- **tracker** (optional, default: "Linear"): Where the tickets live.
- **details** (optional, default: "none"): Project, parent, cycle, labels, priority and every URL in the request.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined
- You MUST NOT guess the team or ask about details because guessed metadata misroutes the issue

## Steps

### 1. Check before writing

Rule out the wrong account, place or duplicate.

**Constraints:**

- You MUST first read which user is logged in to the **tracker**. If you cannot, reply only `Stopped: no access to <tracker>. No issue created.`
- You MUST search the team's issues for the same problem. If an open one covers it, reply with its URL and ask.
- If a named project has no exact match in the **tracker**, You MUST say so and ask.
- You SHOULD read every URL, and note each one that you cannot read.

### 2. Write

Follow Steps 1 to 3 of `~/.pi/agent/prompts/f-whip.md` (the /f-whip template; read the file and skip its Input section). The headings below win.

**Constraints:**

- You MUST write a plain, specific title and exactly this description, with one to three bullets under each heading:
  ```markdown
  ## What

  - The outcome, in one sentence.

  ## Why

  - The problem and its evidence. Mark guesses.

  ## Work

  - The proposed change. A mechanism is a suggestion, not a requirement.

  ## Verify

  - How to check the result.
  ```
- When updating, You MUST keep the old facts, and leave assignee, state and other metadata alone unless asked.
- You MUST NOT include secrets because many people read the tracker.

### 3. Save and read back

File it, then trust only the read-back.

**Constraints:**

- You MUST save the title, description, team, the given details and every URL as a link, and assign a new issue to the logged-in user.
- You MUST read the issue back, compare the creator, assignee, description, details and links, and fix a mismatch on the same issue.
- You MUST reply:
  ```text
  Created|Updated <identifier>: <url>
  Account: <logged-in user>
  Unverified: <unread links and unconfirmed fields, or "none">

  Next: /f-reify <identifier> to go on to a pull request, or /f-plan <identifier> to only plan.
  ```

## Examples

### Example 1: New ticket

**Input:** "f-ticket team OPS: nightly backup skips the archive volume, see https://grafana.example.com/d/7"

**Expected Behavior:** Confirms the account, finds no duplicate, files one OPS issue with the link, reads it back and reports.

## Troubleshooting

### The read-back has no creator

Report `Unverified: creator`.

## Input

$@
