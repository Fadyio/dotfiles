---
description: "Write or rewrite prose without AI writing tropes, by the rules of tropes.fyi."
argument-hint: "<task>"
---

# f-whip

## Overview

Write a draft under the Writing Whip, then remove the tropes that it let through. The rules come live from tropes.fyi by ossama.is (CC BY 4.0).

## Parameters

- **task** (required): The text or file to rewrite, or what to write.

**Constraints for parameter acquisition:**

- If all required parameters are already provided, You MUST proceed to the Steps
- If any required parameters are missing, You MUST ask for them before proceeding
- When asking for parameters, You MUST request all parameters in a single prompt
- When asking for parameters, You MUST use the exact parameter names as defined

## Steps

### 1. Load the rules

The pages hold Markdown in a download link. This prints it:

```sh
rules() { curl -fsSL "https://tropes.fyi/$1" | python3 -c 'import html,re,sys,urllib.parse as u; print(u.unquote(html.unescape(re.search(r"data:text/markdown;charset=utf-8,([^\"]*)", sys.stdin.read())[1])))'; }
rules whip        # how to write
rules tropes-md   # what to remove
```

**Constraints:**

- You MUST read all of `rules whip` before you write, and all of `rules tropes-md` only after a draft is saved, because the list would shape the draft.
- If a page cannot be read, You MUST say so and stop.

### 2. Draft

Save a complete draft in the named file, else in a new file from `mktemp`.

**Constraints:**

- You MUST keep every fact, term, hedge and logical link of the source, and its voice and length.
- You MUST NOT add a claim, cause, contrast or judgment that the source does not make because the user did not make it.

### 3. Remove the tropes

Check the saved draft against each trope.

**Constraints:**

- You MUST rewrite each match, then check the new text once more. Keep a match only for accuracy, a required format, code or a quotation.

### 4. Reply

Give the result only.

**Constraints:**

- You MUST reply with only the final text, or with `Updated <file>.` for a named file. Leave out the draft, the audit and the list of changes.

## Examples

### Example 1: One sentence

**Input:** "f-whip rewrite: The migration isn't just a cleanup, it's a game-changer, and build times dropped a remarkable 30%."

**Expected Behavior:** Replies `The migration cleaned up the build, and build times dropped 30%.` It does not claim that one caused the other.

## Troubleshooting

### A fix adds meaning

Drop the trope and keep the plain statement of the source.

## Input

$@
