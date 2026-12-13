---
name: pr-review
description: Ship, review, and merge Gefifi slices. Use when committing/pushing a finished slice, opening or updating a PR, handling Greptile, CodeRabbit, or OpenCodeReview findings, running the merge gate, or merging.
---

# PR review and merge

Use this after a slice is implemented and validated. The non-negotiable rules
(permissions, security/data invariants, change hygiene) live in `AGENTS.md`;
this skill is the procedure.

## 1. Prepare the branch

1. Rebase on `main` and inspect the log:
   ```bash
   git fetch origin main
   git rebase origin/main
   git log --oneline origin/main..HEAD
   ```
2. Squash any `wip`/`fixup` commits into logical conventional commits.
3. Run the validation commands:
   ```bash
   cd backend && bun x tsc --noEmit && bun test
   cd ..
   bun run check && bun run test && bun run build
   ```
4. Stage only intended files, then inspect the staged diff:
   ```bash
   git status --short
   git add <explicit paths>
   git diff --cached --stat
   ```
   Never stage unrelated formatter or another session's changes.

## 2. Open or update the PR

```bash
git push -u origin <feature-branch>
gh pr create --base main --fill
```

For later pushes, use `git push` and update the PR description only if the scope
changed.

## 3. Handle reviewers

Greptile and CodeRabbit are advisory. Read every inline and outside-the-diff
comment, including their summaries.

- **Greptile credits exhausted**: note it in the PR/session and continue with
  CodeRabbit plus the local review gate. Do not wait indefinitely.
- **CodeRabbit paused**: comment `@coderabbitai resume`.
- **CodeRabbit rate-limited**: wait for the stated reset, then comment
  `@coderabbitai review`.
- **Missing coverage**: run the local gate in section 4.

For every finding:

1. Open the current code and verify the claim against this revision.
2. Fix only confirmed issues.
3. Reply to false positives with one line and resolve the thread.
4. Push fixes in a new commit and repeat until no blocking findings remain.

Known false-positive patterns to check before editing:

- Svelte 5 `prefersReducedMotion` is a `MediaQuery` with `.current`.
- SvelteKit 2.70 `replaceState()` is synchronous; do not assume async key churn.
- Reviewer line numbers can lag the current HEAD after pushes.
- A formatter may already have fixed an indentation/style finding.

## 4. Local merge gate with OpenCodeReview

Use the `ocr_review` tool when available. Scope it to the unreviewed delta, not
the whole branch.

1. Preview the scope:
   ```json
   {
   	"from": "<last-reviewed-commit>",
   	"to": "HEAD",
   	"exclude": "docs/**,backend/scripts/**,**/*.test.ts,**/*.spec.ts",
   	"preview": true
   }
   ```
2. Run the review with a focused time budget:
   ```json
   {
   	"from": "<last-reviewed-commit>",
   	"to": "HEAD",
   	"exclude": "docs/**,backend/scripts/**,**/*.test.ts,**/*.spec.ts",
   	"background": "FINAL MERGE GATE ...",
   	"concurrency": 6,
   	"timeoutMinutes": 6,
   	"overallTimeoutMinutes": 20,
   	"maxTools": 50
   }
   ```
3. Ask for a blocking-only verdict:
   - score `0–5` (`5` = safe now);
   - `SAFE TO MERGE` or `NEEDS ANOTHER REVIEW`;
   - only blocking/high-impact findings with file and line;
   - product invariants and recent fixes as context.

Validate every OCR finding against the current code before changing anything.
Fix confirmed blockers and rerun the gate over the new delta.

## 5. Merge readiness

Merge only when all are true:

1. Backend/frontend tests, type-check, and production build pass.
2. Cloudflare/backend deployment checks are green.
3. No unresolved blocking review findings remain.
4. The latest delta scores `4/5` or `5/5` on the local gate with no
   high/critical blockers, or the user accepts a documented exception.
5. The user explicitly asked to merge.

Never treat an OCR score as permission to merge by itself.

## 6. Merge and verify

```bash
gh pr merge <number> --squash --delete-branch
gh pr view <number> --json state,mergedAt,mergeCommit
git fetch origin main
git log -1 --oneline origin/main
```

If `gh` says it cannot switch to `main` because another worktree holds it, the
server merge may still have succeeded. Verify the PR state and `origin/main`
before retrying.

After merge:

- Confirm the merge commit is on `main`.
- Confirm the remote feature branch is gone.
- Check the post-merge deployment/build.
- Report the PR link, merge commit, and any remaining risk.

## 7. Failures to watch for

- A green Cloudflare upload is not a deploy check; follow the redirects in
  `AGENTS.md` after hosting/routing changes.
- Never merge to make a red check disappear.
- Never rewrite a pushed branch to hide review history; add a fix commit.
- Never commit unrelated formatting or another worktree's files.
