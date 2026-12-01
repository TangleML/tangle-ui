---
name: review
description: Code review of a PR in this repo or another (e.g. TangleML/tangle), or of the current commit, against the target repo's standards. Use when the user asks for a code review or mentions reviewing changes.
disable-model-invocation: true
allowed-tools: Bash(git *), Bash(gh *), Read, Grep, Glob, Agent
argument-hint: [PR number | owner/repo#number | PR URL]
---

# Code Review

Review code changes against project coding standards. This project uses **GitHub stacks** via `gh stack` — each branch is a PR in a stack and may contain multiple commits. Use only Git and the GitHub CLI for repository and stack operations.

`disable-model-invocation` is deliberate: a review only happens when a human asks for one. The single
exception is the `gardening` skill, whose E8 self-review **reads this file** and applies Step 1 and the
"What to Check" criteria to its own PR, skipping the interactive Steps 2–3. Keep those steps separable —
gardening cannot answer an `AskUserQuestion` prompt.

## Step 0: Determine Review Target

Check if the user provided a PR as an argument: a number (`/review 1234`), an `owner/repo#number`, or a PR URL.

**If a PR was provided**:

```bash
gh pr view <number> --json number,title,url,headRefOid,baseRefName,isDraft,author --jq '{number, title, url, head_sha: .headRefOid, base: .baseRefName, isDraft, author: .author.login}'
gh pr diff <number>
```

**If the PR lives in another repository** (`owner/repo#number` or a URL), add `--repo owner/repo` to every `gh pr` call and use `repos/owner/repo/...` in every `gh api` call. The rest of this skill applies, with two differences spelled out below: "What to Check" is this repo's standard, so for another repo apply **that repo's** conventions (see Step 0b), and the diff may be far larger than a stacked PR here, so:

- Save the diff to `$TMPDIR` (`gh pr diff <n> --repo owner/repo > $TMPDIR/pr<n>.diff`) and read it per file (`awk '/^diff --git a\/<path>/,/^diff --git a\/[^<]/'`) rather than in one go; a 7k-line diff is unreadable as a single tool result.
- Clone the repo into `$TMPDIR` (from a local clone if one exists, then `git fetch origin '+refs/pull/<n>/head:refs/remotes/pr/<n>'`) so `git show pr/<n>:<path>` gives whole files and exact line numbers. Never check out, reset or run tests in a live working clone — only in the scratch copy.

**If no argument was provided**, try the current branch:

```bash
gh pr view --json number,title,url,headRefOid,baseRefName --jq '{number, title, url, head_sha: .headRefOid, base: .baseRefName}'
gh pr diff
```

Note the **base branch**. In a GitHub stack the base is usually the _parent PR's_ branch (not `main`), and `gh pr diff` is already scoped to that base — so the diff it returns contains **only this PR's own changes**. Trust that scope (see "Stack Awareness" below); don't widen it with `git diff main...HEAD`.

**If no PR exists for the current branch**, fall back to local commit review:

- Use `git show HEAD` as the diff source (existing behavior)
- Skip all comment posting steps later — just output the review to chat
- This fallback reviews only the current commit, not the entire branch or stack.

Store the **PR number** and **head commit SHA** for comment posting later.

## Step 0b: Know the ground before reading the diff

- **Existing reviews first.** `gh api repos/{owner}/{repo}/pulls/{n}/comments` and `.../reviews`: don't re-raise what a human or bot already posted, and when a bot finding is wrong (an "unused variable" that another module reads), say so in the review body rather than leaving it to confuse the author.
- **Draft, distance, mergeability.** Note `isDraft`, how far the branch is behind its base (`git log --oneline <merge-base>..origin/<base> | wc -l`) and `mergeStateStatus`. A draft is still reviewed when asked — say so in the body. A branch far behind its base is where semantic conflicts hide (see "Verify before you assert").
- **For another repo, learn its conventions**, since the skills under "What to Check" are this repo's: read its `CLAUDE.md`/`AGENTS.md`, `CONTRIBUTING.md`, CI workflows (`.github/workflows/`) and manifest (`pyproject.toml`, `package.json`) for the language floor, formatter and test runner, then skim the modules the PR touches for the patterns it should match (how routes are wired, how errors map to status codes, how tests share fixtures). Frame findings in that repo's terms; don't import tangle-ui's primitive or comment rules into a Python backend.
- **Find the consumer.** When the PR changes an API another repo consumes (tangle ↔ tangle-ui), open the consumer: tangle-ui's generated client (`src/api/types.gen.ts`, `src/api/sdk.gen.ts`) and the hand-written services under `src/services/`. Compare paths (trailing slashes), field names, enum values, pagination keys, and nullable-vs-omitted (`response_model_exclude_none` drops `None` fields). A workaround already present in the consumer — an N+1 fetch, a hand-written DTO because the generated client lacks the route — is evidence for a backend finding.

## Step 1: Review Process

1. **Only review changed code**. Do not flag pre-existing issues unless they directly cause problems with the new changes.
2. **Source of truth**:
   - **PR mode**: Use `gh pr diff <number>` for the diff
   - **Fallback mode**: Use `git show HEAD --stat` then `git show HEAD` for the diff. Do NOT use `git diff main...HEAD` as this shows all commits in the stack.
3. **Read files**: Always read the full files being reviewed to understand context, not just the diff.
4. **Track locations**: For each finding, record the exact file path and line number from the diff — these are needed for posting inline comments.

## Stack Awareness (GitHub)

PRs in this repo are **stacked** — each PR builds on the one below it, and they're reviewed (and merged) bottom-to-top. A finding only belongs on the PR that _introduced_ it.

- **Scope to this PR's own diff.** `gh pr diff <number>` already returns only the changes this PR adds on top of its base (the parent PR's branch). Review exactly that set — do not pull in code from parent PRs or unrelated files.
- **Don't re-flag what an earlier PR in the stack introduced.** If a line of code or a pattern came from a lower PR, it's out of scope here even if it shows up as surrounding context — it was (or should have been) reviewed on that PR. Re-raising it duplicates comments across the stack and creates noise on the wrong PR.
- **Watch for context vs. additions.** When reading a file for context, distinguish lines this PR _added/changed_ (the `+` lines in the diff) from lines that merely surround them. Only the former are in scope. When in doubt, confirm a line is part of this PR's diff before commenting on it.
- **Exception — new or extracted files.** A file this PR creates (including one extracted/moved from elsewhere) is the author's to get right, so its contents are fair game even if some lines were copied verbatim from older code. Say so in the comment ("this file is new here, so flagging…").
- **Cross-stack observations belong in prose, not inline comments.** If you notice the same issue recurring across PRs (e.g. a helper that keeps getting duplicated), mention it once in the summary and point to the PR where the fix belongs — don't post the same inline comment on every PR.
- **Carrying forward:** if you reviewed a lower PR in this session, remember what you already flagged there and don't repeat it when its code reappears as context higher in the stack.

## What to Check

For tangle-ui PRs, changed code should follow this project's documented standards and React best practices. **These skills are the source of truth — consult them rather than guessing, and frame findings in their terms** (link the relevant one in the comment). For a PR in another repository, skip this list and use "Stack-neutral checks" plus that repo's own conventions:

- **`ui-primitives`** — `BlockStack`/`InlineStack`/`Text`/`Heading`/`Paragraph`/`Button`/`Icon`, the `tone` prop, when raw HTML is acceptable
- **`react-patterns`** — Rules of Hooks, React Compiler compatibility, provider/custom-hook structure
- **`typescript-standards`** — no unsafe `as`, type guards, `interface` vs `type`, naming
- **`project-conventions`** — file structure, import order, **comments policy**, error handling, no inline styles for static values
- **`tanstack-query`** / **`tanstack-router`** — server-state and routing patterns
- **`accessibility`** — interactive components, forms, dialogs, ARIA

Review changed code for violations, prioritizing:

### High Priority

- Unsafe type casting (`as`) — suggest type guards instead (`typescript-standards`)
- Potential runtime errors (undefined access, null checks)
- Missing error handling; security concerns
- Incorrect use of React hooks — missing/**unstable** deps (e.g. effects depending on an object rebuilt every render), conditional hooks, unnecessary `async` (`react-patterns`)
- React Compiler violations — mutating during render, reading refs during render (`react-patterns`)
- **React Compiler registration** — when a PR adds a new component/hook, or moves/renames a registered one, confirm `react-compiler.config.js` is updated. A new file under an already-enabled directory is covered automatically; a new top-level file is NOT, and a **rename leaves a dead entry pointing at a deleted file** while the new file loses coverage
- Invalid or inaccessible markup — e.g. nested interactive elements (`<a><button>` from `<Link><Button>`; use `<Button asChild>`), missing labels (`accessibility`)

### Medium Priority

- **UI primitives used incorrectly — not just whether they're imported.** A file importing `BlockStack` does NOT mean it uses primitives everywhere it should. Scan every changed JSX block for the raw-HTML equivalents (`ui-primitives`):
  - `<div className="flex flex-col …">` → `BlockStack`; `<div className="flex …">` (row) → `InlineStack`
  - Hardcoded color classes on text (`text-muted-foreground`, `text-rose-600`, …) → the `tone` prop (`subdued`, `critical`, …)
  - Raw `<h1>`–`<h6>` / `Text as="h*"` → `Heading`; raw `<p>` → `Paragraph`; styled `<span>` → `Text` (e.g. `font="mono"`, not `className="font-mono"`)
  - Repeated Tailwind class combinations across elements → suggest extracting a small component
- Import order violations (external → internal `@/` → relative; `project-conventions`)
- Duplicated logic that should be extracted — especially against helpers/components established **earlier in the same stack** (recurring drift is worth a shared util)

### Low Priority

- **Excessive or low-value comments** (`project-conventions` → Comments & Documentation). Comments should explain _why_, not narrate _what_. Flag:
  - Comments restating what the code plainly does (`// loop over items` above a `.map`)
  - Redundant doc comments on self-explanatory functions/variables
  - Commented-out code
  - Keep the good ones: non-obvious reasoning, trade-offs, gotchas, and links
- Inline `style={}` for **static** values → use Tailwind classes (inline style is only for dynamic/computed values; `project-conventions`)
- Deeply nested ternaries / long conditional chains in JSX → extract a helper or use early returns
- Naming that doesn't match conventions (`typescript-standards`)
- Redundant code (unnecessary null coalescing, dead defensive branches); unused props or parameters; minor style inconsistencies

### Stack-neutral checks (any repo, any language)

The lists above are tangle-ui's standards. These apply everywhere, backend PRs included, and found the real issues when this skill was run on TangleML/tangle (Python, FastAPI, SQLAlchemy) PRs:

- **Claims vs. code.** Every sentence in the PR description, a docstring or a test name is a claim ("every startup calls it", "returns null when…"). Check the ones the code has to honour: a helper only tests call, a comment describing a history the repo doesn't have, a field the serializer omits rather than nulls.
- **Wiring duplicated across hosts or entry points.** Three copies of one setup block (`api_server_main.py`, `start_local*.py`, …) is a design finding, not a style nit — especially when the shared place (`setup_routes`) already owns the pieces being copied and the copies miss something it has (a read-only toggle, a lifespan).
- **Persistence and transaction boundaries.** An in-place edit of a JSON/dict column is only saved if the mapping tracks it (`MutableDict`) — check the type map before flagging _or_ clearing it. Note what runs inside a write transaction (hooks, classifiers, network calls) and what a second write on the same session does.
- **Private-name imports and duplicated shape knowledge.** `module._PRIVATE` imported elsewhere, or the same dict shape and normalisation spelled in a writer and a reader, is a seam that belongs on the type that owns it.
- **Consumer-facing cost.** Fields the consumer already pays for with extra requests; pagination tokens that can be forged or replayed; status codes and error-body shapes that differ from the rest of the same server.
- **Language floors.** `requires-python` / `engines` vs. features used (`enum.StrEnum` is 3.11+, `match` 3.10+). Read the floor from the PR's base, not from memory — it moves.

### Verify before you assert

When a finding depends on runtime behaviour, run it; a 20-line script beats a paragraph of speculation, and the review body must say what was verified.

- **Merge and test in a scratch worktree.** `git worktree add $TMPDIR/<repo>-<n> -B merge-<n> origin/<base>`, `git -c commit.gpgsign=false merge --no-edit pr/<n>`, then the repo's test command. A clean textual merge on a branch 40 commits behind can still hide a semantic conflict; green on the merge settles it. For a Python repo, an existing environment's interpreter runs the suite against the worktree with `PYTHONPATH=<worktree>`, so imports resolve to the merged code rather than an installed copy.
- **Exercise the path the tests can't reach.** A race, a savepoint rollback, a second write on the same session: a short script against the worktree, with `mock.patch.object` to force the branch. Say in the comment that you ran it and what came back.
- **Don't assert what you didn't run.** If a check wasn't possible (no interpreter, no network), mark the finding unverified rather than dropping the hedge.

## Review Output Format

Present findings in this format:

```markdown
## Issues Found

### 1. **[Issue Title]** - [File:Line]

[Code snippet showing the problem]
**Why**: [Brief explanation]
**Fix**: [Suggested solution]

---

## What's Good

- [Positive observations about the code]
- Note if file was added to `react-compiler.config.js` (React Compiler enabled)

---

## Summary Table

| Issue | Severity        | Location  |
| ----- | --------------- | --------- |
| ...   | High/Medium/Low | file:line |
```

## Step 2: Select Comments to Post (PR mode only)

**Skip this step entirely if in fallback mode (no PR).** If there are no findings, skip to the end. **Also skip it when the request already made the choice** ("post all comments", "post everything"): go straight to Step 3 with every finding. Asking again is noise, and in an autonomous run it blocks the work.

### 2a: All or a selection

With **more than 4 findings**, first ask one **single-select** `AskUserQuestion` with exactly two options:

- `All findings (12)` → post every finding and go straight to Step 3 — ask nothing else
- `Choose which to post` → continue to 2b

With 4 or fewer findings, skip 2a: they fit in a single question, so go straight to 2b.

### 2b: Pick findings

Only after 2a comes back as `Choose which to post` (or was skipped), make a **separate** `AskUserQuestion` call with **multi-select** listing the findings. Never bundle 2a and 2b into one call — that makes the user step through every breakdown question even after answering "All".

`AskUserQuestion` allows at most 4 options per question and 4 questions, so up to 16 findings fit one per option. Beyond that, group related ones into a single option (by severity or shared root cause) rather than leaving any out. Don't add an "All findings" option here — 2a already offered it.

Each finding option should show:

- Severity
- File path and line number
- Issue title
- A brief preview of the comment that would be posted

Example options:

- `[High] src/utils/api.ts:42 — "Unsafe type cast" → suggest type guard instead of as`
- `[Medium] src/components/List.tsx:15 — "Missing UI primitive" → use BlockStack instead of div`

Post only the selected findings. If the user selects none, skip to the end.

## Step 3: Post Selected Comments (PR mode only)

**Skip this step entirely if in fallback mode (no PR).**

Determine the repo owner/name (for a cross-repo target it is the `owner/repo` from the argument):

```bash
gh repo view --json nameWithOwner --jq '.nameWithOwner'
```

Re-fetch `headRefOid` right before posting and use that as `commit_id`: the author and other sessions push in parallel, and a review pinned to a stale commit lands as "outdated". Take each `line` from the file at the PR head (`git show pr/<n>:<path> | grep -n '<anchor>'`), not by counting diff lines; in a new file every line is in the diff, in a modified file the line must sit inside a `+` hunk.

Post all selected findings as **one review** — a single notification and timeline entry for the author, instead of one per comment. Every inline comment **and** the review body **must** start with the AI disclaimer:

```markdown
> 🤖 This is an AI-generated code review comment.

<rest of the comment body>
```

The review body is required: a one-line summary with the severity split (e.g. `7 findings inline below: 3 medium, 4 low`), what was **verified** (merge + suite result, scripts run, consumer contract checked), any bot false positives you are overriding, cross-stack observations from "Stack Awareness", and a short "what's good". A review that only lists faults reads as hostile and hides which parts the author can trust.

Post using a quoted heredoc, so backticks and `$` in comment bodies reach GitHub untouched. When bodies contain code fences, double quotes or several paragraphs, hand-escaped JSON is where reviews get lost: write the bodies as Python triple-quoted strings in a `$TMPDIR` script, `json.dumps` the payload to a file, check it loads (`python -c "import json; json.load(open('payload.json'))"`), then `gh api ... --input payload.json`.

```bash
gh api repos/{owner}/{repo}/pulls/{pr_number}/reviews --input - --jq '.html_url' <<'EOF'
{
  "commit_id": "<head_sha>",
  "event": "COMMENT",
  "body": "> 🤖 This is an AI-generated code review comment.\n\n<summary>",
  "comments": [
    {
      "path": "<file>",
      "line": <line>,
      "side": "RIGHT",
      "body": "> 🤖 This is an AI-generated code review comment.\n\n<comment>"
    }
  ]
}
EOF
```

The review is all-or-nothing: if any comment's line is outside the diff, GitHub rejects the whole review with a 422 and posts nothing. Before posting, confirm each `line` falls inside a hunk of `gh pr diff` on the new side. If a 422 still comes back, move the offending finding into the review body (citing `file:line`) and retry — never drop it silently.

After posting, share the review URL and show a summary:

| #   | File                       | Issue                | Posted      |
| --- | -------------------------- | -------------------- | ----------- |
| 1   | src/utils/api.ts:42        | Unsafe type cast     | Inline      |
| 2   | src/components/List.tsx:15 | Missing UI primitive | Review body |

## Review Principles

- **Be specific**: Include file paths and line numbers
- **Be actionable**: Provide concrete fixes, not vague suggestions
- **Be proportional**: Don't over-engineer simple code
- **Acknowledge good patterns**: Note when code follows best practices — including correct primitive/`tone` usage and well-judged comments
- **Don't nitpick**: Focus on meaningful improvements
- **Keep style findings proportional**: Comment/primitive/naming nits are usually Low severity — group them, don't let them dominate the review, and cite the relevant standards skill so the author can see the rule
- **Apply the target repo's conventions, not this repo's**: when reviewing another repository, cite its own docs and patterns (Step 0b); a finding framed in tangle-ui vocabulary on a Python PR gets ignored
- **Say what you verified**: a finding that comes with "ran it on the merge, here is what came back" gets fixed; one that speculates gets debated
- **Offer to fix**: After review, ask "Want me to fix these?" — unless the user asked only to post, in which case stop at the summary

## What NOT to Do

- Don't review unchanged code (unless it causes issues with new code)
- Don't suggest rewrites of working code just for style preferences
- Don't flag issues that are already present in the codebase (pre-existing)
- **Don't re-flag issues introduced by an earlier PR in the stack** — review only what _this_ PR's diff adds (see "Stack Awareness")
- Don't recommend adding complexity without clear benefit
- Don't suggest patterns that conflict with existing codebase conventions — when unsure what the convention is, check the relevant standards skill before flagging
- Don't post from a subagent — delegate reading and verification when the diff is large, but collect the findings and post the review from the main thread
- Don't run tests or scripts in a live clone — a scratch clone or worktree under `$TMPDIR` only
