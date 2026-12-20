# devkit — agent development skills

A **decoupled** suite of skills for ongoing AI-agent-driven feature development and bug prediction / analysis / fix. The suite itself obeys the principles it enforces: every skill is single-responsibility (SRP), workflows depend on foundations by role not path (DIP), and shared knowledge lives in exactly one place (DRY).

## Naming convention — how to read the suite at a glance

Every skill follows one pattern, so they cluster together and their role and order are obvious in any listing:

```
devkit - NN - role
  │       │     └─ what it does (onboarding, standards, patterns, testing, review …)
  │       └─ run order + tier: 01–06 = foundations, 07–10 = workflows
  └─ suite tag: instantly recognizable as part of this kit
```

So `devkit-09-bug-analyze` reads as *"the devkit suite, step 9, the bug-analysis stage."* Zero-padded numbers mean a plain alphabetical directory listing is already in the right order.

## The map

**Foundations (01–06)** — the reusable capability layer. Each also works standalone.

| Skill | Owns | Use it when |
|---|---|---|
| `devkit-01-onboarding` | Domain context: entities, invariants, layers, conventions, test setup → `.agent-context/` | First contact with a codebase; context missing/stale |
| `devkit-02-standards` | SOLID · DRY · clean code · clean architecture (the quality bar + checklist) | Writing/judging any code; "is this clean?", "refactor" |
| `devkit-03-patterns` | Design-pattern decision engine — *when/which* (wraps the project's decision guide) | A design choice, conditional ladder, subclass blowup |
| `devkit-04-testing` | Unit + feature coverage matched to the repo | Code changed; "add tests"; regression test for a fix |
| `devkit-05-review` | Atomic changes + the pre-commit Change Report (never commits) | Wrapping up any change for your review |
| `devkit-06-authorship` | No AI footprint; code reads as yours; you commit manually | Any code/comment/commit text is produced |

**Workflows (07–10)** — the jobs. These are composition roots; they sequence the foundations and add no duplicated rules.

| Skill | Does | Hands off to |
|---|---|---|
| `devkit-07-feature` | Builds a feature end-to-end | → review, you commit |
| `devkit-08-bug-predict` | Proactively flags likely defects (ranked, doesn't change code) | → `devkit-09-bug-analyze` |
| `devkit-09-bug-analyze` | Root-causes a bug; writes a failing regression test | → `devkit-10-bug-fix` |
| `devkit-10-bug-fix` | Minimal root-cause fix; makes the test pass | → review, you commit |

## How the pieces compose

```
   FEATURE WORK ───────▶ devkit-07-feature ─────────┐
                                                     │ composes
   BUG WORK                                          │
   devkit-08-bug-predict ─▶ devkit-09-bug-analyze ─▶ devkit-10-bug-fix
                                                     │ composes
                                                     ▼
   ┌──────────────────── FOUNDATIONS (01–06) ────────────────────┐
   │ 01-onboarding · 02-standards · 03-patterns ·                 │
   │ 04-testing · 05-review · 06-authorship                       │
   └─────────────────────────────────────────────────────────────┘
```

The arrows are composition: `devkit-07-feature` and `devkit-10-bug-fix` are composition roots that invoke the foundations rather than restating their rules.

## How each of your requirements maps to a skill

| Requirement | Skill |
|---|---|
| SOLID · DRY · clean code · clean architecture | `devkit-02-standards` (single source of truth) |
| Design patterns + a *when/which* decision engine | `devkit-03-patterns` (wraps this project's `design-patterns-decision-guide.md` + the `design-data-modeling` skill — no duplication) |
| Unit **and** feature test coverage | `devkit-04-testing` |
| Atomic changes + detailed pre-commit report | `devkit-05-review` (+ report template) |
| No AI footprint; every commit manual | `devkit-06-authorship` + `devkit-05-review` (agent never runs git writes) |
| Full domain context via an onboarding skill | `devkit-01-onboarding` (output consumed by all others) |
| Decoupled skills | the whole layout — SRP per skill, DIP between tiers, DRY across them |

## The lifecycle of a change

1. **Onboard** (`devkit-01-onboarding`) → persist the real domain model to `.agent-context/`.
2. **Do the work** (`devkit-07-feature` *or* the `08 → 09 → 10` bug pipeline).
3. **Stay clean** (`devkit-02-standards`, `devkit-03-patterns`) → a pattern only when friction is real.
4. **Test** (`devkit-04-testing`) → unit + feature; a regression test for fixes.
5. **Stay invisible** (`devkit-06-authorship`) → the diff reads as your team's own.
6. **Package for review** (`devkit-05-review`) → one atomic change per unit, each with a report at `.agent-reviews/NNNN-slug.md`.
7. **You review and commit.** The agent never commits, pushes, or opens a PR.

Artifacts produced (none committed):
- `.agent-context/domain-model.md` — persisted domain understanding (template in `devkit-01-onboarding/assets/`).
- `.agent-reviews/NNNN-{slug}.md` — one report per atomic change, with a suggested commit message in your repo's style (template in `devkit-05-review/assets/`).

## Layout

```
devkit/
├── README.md
├── devkit-01-onboarding/      ── foundations (01–06) ──
│   └── assets/domain-model.template.md
├── devkit-02-standards/
├── devkit-03-patterns/
├── devkit-04-testing/
├── devkit-05-review/
│   └── assets/change-report.template.md
├── devkit-06-authorship/
├── devkit-07-feature/         ── workflows (07–10) ──
├── devkit-08-bug-predict/
├── devkit-09-bug-analyze/
└── devkit-10-bug-fix/
```

## Installing & decoupling notes

- Each subdirectory is a **self-contained, independently installable skill** (a `SKILL.md` plus any `assets/`). Install the whole suite or any subset.
- Workflows depend on foundations by **capability, not hard path**: `devkit-03-patterns` uses the `design-data-modeling` skill if installed, else this project's decision guide; `devkit-01-onboarding` consumes an existing onboarding doc if one is present. If a foundation isn't installed, the workflow does that step inline and notes the reduced rigor instead of failing.
- Keep this project's existing **`design-data-modeling`** skill and pattern reference guides installed so `devkit-03-patterns` has its full decision engine to defer to.

## Re-branding the prefix

The `devkit-` tag and the `NN` numbers are just a convention. To rebrand (e.g. to your team's namespace), rename each directory and update the matching `name:` in its frontmatter plus the cross-references in the bodies — the identifiers are the only thing that needs to stay in sync. The numbers encode tier + recommended order; keep them zero-padded so listings stay sorted.
