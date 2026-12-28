---
description: "Write a short RFC that tells the story of what we will build, and save it in a Linear project."
argument-hint: "<concept> <project> [sources] [owner]"
---

# f-rfc

## Overview

Write an RFC of 600 to 1,200 words that a reviewer can read once and decide on. Reviewers treat what it states as agreed, so each gap becomes an open question.

## Parameters

- **concept** (required): The idea to propose.
- **project** (required): The Linear project that gets the document.
- **sources** (optional, default: "none"): URLs, files, tickets and facts to use.
- **owner** (optional, default: "the current Linear user"): The only owner that the RFC names.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined

## Steps

### 1. Gather

Learn how the system works today.

**Constraints:**

- You MUST find exactly one project with that name with `list_projects`. If there is none, ask whether to create it, and if there are several, ask which one. Then stop.
- You MUST read every source and the code that the concept touches and search Linear for related documents and issues.

### 2. Write

Follow Steps 1 to 3 of `~/.pi/agent/prompts/f-whip.md` (the /f-whip template; read the file and skip its Input section). The headings and terms below win.

```markdown
**Owner:** @<owner> **Team:** <team> **Status:** DRAFT **Project:** <link> <related links>

## Summary

<problem, proposal and outcome in three to five sentences>

## Background

<how it works today and what goes wrong, with sources>

## Goals

<three to five outcomes, then "Out of scope:" with reasons>

## Proposal

<follow one order or request through the system, with the main diagram>

## Changes by repo

<per repo: what it owns, where the change goes, the contract>

## Details

<one collapsed `+++ <repo>` block each: shapes, keys, flags, ordering>

## Rollout

<numbered: flag, shadow or pilot, ramp, revert>

## Risks

<each with its mitigation>

## Alternatives considered

<each with why it lost>

## Open questions

<each with (Answerer: <who, or unknown>)>
```

**Constraints:**

- You MUST NOT invent a metric, target, date, owner or decision because reviewers take it as agreed. Make it an open question.
- You MUST include one or two `mermaid` diagrams of at most eight nodes, with the same names as the text.
- You MUST write the Summary and Proposal as prose, and drop a section only if it is empty.
- You SHOULD leave out function bodies, full schemas, test cases and steps that belong in a ticket.
- You MUST leave out secrets because the document is shared.

### 3. Save and read back

Create one document.

**Constraints:**

- You MUST read the logged-in account with `get_user` (`query: "me"`). If you cannot, stop and say so.
- You MUST save it with one `save_document`, titled `RFC: <short name> - <one-line description>`, then read it back with `get_document` and patch the same document if formatting was lost.
- You MUST NOT create tickets, projects or milestones unless asked because they create work that nobody planned.

### 4. Report

Reply with this only.

**Constraints:**

- You MUST list every open question of the document:
  ```
  Document: <url>

  Open questions:
  - <question> (Answerer: <who, or unknown>)

  Unverified facts:
  - <fact and why, or "None">

  Next: /f-ticket for each part, once the open questions are answered.
  ```

## Examples

### Example 1: Missing project

**Input:** "f-rfc batch webhook deliveries into 5 second windows, project Webhook Delivery"

**Expected Behavior:** Asks "No Linear project named Webhook Delivery exists. Should I create it?" and saves nothing.

## Troubleshooting

### A collapsed section is lost after the save

Replace it with a `### <repo>` heading under Details.

## Input

$@
