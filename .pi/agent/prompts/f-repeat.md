---
description: "Explain the previous agent turn again in short, plain English with sections, bullets and ASCII diagrams."
argument-hint: "[focus]"
---

# f-repeat

## Overview

Explain the last agent turn again in ASD-STE100 Simplified Technical English with a casual tone, for when it was too long or dense.

## Parameters

- **focus** (optional, default: "the whole last turn"): The part to explain.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined

## Steps

### 1. Take the last turn

Its text, tool calls, edits and results are the only source.

**Constraints:**

- If there is no earlier agent turn, You MUST say so in one line and stop.
- If **focus** is given, You MUST explain only that part, in one section, without background that it does not name.
- You MUST NOT run tools, change files, or add facts or advice because the user wants the same content in a clearer form.

### 2. Write it again

Go from the big picture to the details: what happened, why, how, what is next.

**Constraints:**

- You MUST keep every important point, number, path and command.
- You MUST use short headings, bullets with one idea each, common words, the active voice, and sentences of mostly under 15 words. No comma splices.
- You SHOULD draw flows, order, state or before and after as plain ASCII in a code block of at most 80 columns. Leave it out if it only repeats a list.
- You MUST start with the first section and end after the last point, with no greeting, recap or offer.

## Examples

### Example 1: Explain a fix

**Input:** "f-repeat" after a long answer about a cache bug

**Expected Behavior:** Replies with "What broke", "Why", "The fix" and "What's next" in short bullets, with this diagram:

```
request --> [cache] --hit--> response
               |
              miss --> [db] --> fill cache --> response
```

## Troubleshooting

### The source is very long

Keep the main points, and put minor details in one short last section.

## Input

$@
