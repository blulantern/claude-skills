# Change {{NNNN}} — {{short title}}

_Status: **Awaiting your review — nothing has been committed.**_
_Prepared: {{date}} · Base ref: {{git ref}} · Type: {{feature · bug fix · refactor}}_

---

## Summary
> One line: what this change does.

{{…}}

## Motivation (Why)
> The feature requirement or the bug. For a bug fix, trace symptom → root cause.

- **Problem / requirement:** …
- **Symptom (if bug):** …
- **Root cause (if bug):** … _(see analysis: `.agent-reviews/…` or `devkit-09-bug-analyze` output)_
- **Why this approach:** …

## Scope — files touched
| File | Change | Why |
|---|---|---|
| `path/…` | {{added/edited/removed}} | … |

## Design Decisions
- **Pattern(s) used or deliberately avoided:** {{e.g. "introduced Strategy for pricing rules — friction: pricing branched in a switch that grew per rule; rejected: leaving the switch (violates OCP). Simpler form considered: a function map — chosen Strategy because rules carry per-instance config."}} _(from devkit-03-patterns)_
- **SOLID:** {{which principles this respects / how}}
- **DRY:** {{knowledge consolidated; any coincidental duplication intentionally left}}
- **Clean code:** {{naming/size/error-handling notes}}
- **Clean architecture:** {{boundary respected; dependency direction; mapping at edges}}
- **Justified exceptions:** {{any deliberate deviation + why, or "none"}}

## Tests
> What was added and what it proves. The human should be able to explain coverage from this alone.

| Test | Kind | Asserts | Notes |
|---|---|---|---|
| `test name` | unit | {{behavior/edge/failure}} | … |
| `test name` | feature | {{end-to-end slice}} | … |

- **Regression test (bug fixes):** {{name}} — failed before the fix, passes after. ✅
- **Full suite:** {{command}} → {{result}}.
- **Coverage of changed code:** {{summary; risky branches covered}}.

## Risk & Rollback
- **What could break:** …
- **Blast radius:** …
- **How to revert:** {{the change is one atomic unit; revert by …}}

## Suggested commit message
> In this repo's established style, for you to copy. No AI attribution.

```
{{type(scope): concise subject in repo convention}}

{{body explaining what and why, wrapped to repo norm}}
```

## Review checklist
- [ ] Change is **atomic** (one logical change).
- [ ] Standards checklist passes (SOLID / DRY / clean code / clean architecture).
- [ ] Coverage checklist passes (unit + feature; edges + failures; regression test for fixes).
- [ ] Full test suite green; no existing test weakened to pass.
- [ ] Reads like our own code (naming, style, comment voice).
- [ ] **Nothing committed** — awaiting manual commit by me.
