# Improve the process, not copy the model

Each build should leave **the process** better (the skill, the toolkit, the gates, the cue dictionary), and should leave
**nothing vehicle-specific** for the next car to inherit. This file describes how to do that during a build and at the
end of every session.

## 1. Why not start from another model
On the Escalade IQ, the first scaffold copied scout-terra's spec and generators. That looks like a head start, but:

- The copied numbers are the wrong car's numbers. Each one has to be found and replaced, and the ones you miss show
  up later as "template leftovers": the Escalade carried scout-terra's `front_protection` and `rear_steps` variants,
  which named parts it never had, until sweep 19.
- It hides which values came from this car's sources, so provenance and confidence become meaningless.
- It teaches nothing. The next build still has no better method, only a longer chain of copies.

Earlier builds contribute their **method**: generator structure, the order of passes, toolkit capabilities, gates,
lessons and cue rules. Every number, outline and part comes from this vehicle's own sources. Scaffold with
`cli new <id> --body <style>`.

## 2. How to improve the process during a build
- **When the toolkit can't express something, add the capability, opt-in.** The Escalade wordmark needed a block face
  no font had, so `badges-cadillac.scad` gained `bd_font = "block"` with defaults that change nothing. Every other model
  stays identical (`npm run regress`). Don't paste a one-off hack into the model's generator when the capability will
  recur.
- **A class of defect gets a gate or a checklist item,** not just a fix. Examples: floating roof rails mean long
  add-ons need a gap check along their whole length; a silent font fallback means badge fonts get verified.
- **Write the lesson when you fix it**, in `references/lessons-learned.md` under the build's section. Waiting until the
  end loses the detail.

## 3. Additive updates to the skill (rules)
- **Add, don't replace.** Append new sections dated by build (`## 13. Version 5 (date): ...`). Add rows to tables and
  items to checklists. Keep earlier lessons: they record failure modes that can come back on another body style.
- **Supersede explicitly.** If a new finding contradicts an old rule, keep the old one and add a line under it:
  `Superseded (<build>, <date>): <new rule>, because <evidence>.`
- **Normalise.** Write rules in vehicle-agnostic form (fractions of wheelbase, "SUV backlights are nearly upright"),
  and give the car as the evidence, not as the rule.
- **Split when a file grows past about 300 lines, or a topic has its own sequence.** Make a new reference file, link it
  from the SKILL.md resource table, and say when to read it (e.g. `vector-cad-base.md`, `region-passes.md`).
- **Sync** toolkit changes into `assets/toolkit/` and the project agent (`.claude/agents/vehicle-3d-modeler.md`), in the
  project and in the skill's copy.

## 4. End-of-session retrospective (do it unprompted at the end of each build or long session)
The user should not have to ask for a retrospective. At the hand-off of a build, or of a session with three or more
change requests:

1. **List every user callout**, verbatim from the conversation, in order.
2. For each one, fill in a row of the **callout ledger**:

   | Callout (user's words) | What went wrong | Root cause in the process | The prompt that would have prevented it | Preemption now in the skill (file §) |
   |---|---|---|---|---|

   *"The prompt that would have prevented it"* is the instruction the user would have had to give up front, e.g. "read
   the windshield's taper in the front view". That instruction is exactly what the skill must now say by default.
3. **Turn each preemption into text in the right place**:
   - Phase 0 questions → `realism-checklist.md`
   - region checks → `region-passes.md`
   - cue rules → vehicle-photo-measurement `cue-dictionary.md` / `observability.md`
   - concrete failures → `lessons-learned.md`
   - the summary and ledger → `process-retrospective.md` (new numbered section)
4. **Look for the theme across callouts**, not just the rows. On the Escalade, the theme was "a rich source (the
   vector) was used as a check instead of as the base, and the exterior was only reviewed where the user pointed". The
   fixes were the vector CAD-base phase and region passes run unprompted.
5. **Record what went right**, so it's kept: on the Escalade, calibrated end views, the same-camera shaded twins, and
   opt-in library growth.
6. **Update memory** for the project (open items, decisions), and **save the ledger** in
   `models/<id>/reports/retrospective.md`.
7. Offer an eval prompt for the theme (`evals/evals.json`), so the next skill revision can be tested against it.

## 5. Ship hygiene (also a user callout on the Escalade)
- Follow the user's global git rules: identity, no AI trailers, and a subject line, a blank line, then the body. Write
  the message with a heredoc so the blank line survives.
- **Versioning:** every PR into main bumps the SemVer version in the manifest (new model or feature = minor, fix =
  patch), adds a `CHANGELOG.md` section, and is tagged `vX.Y.Z` on the merge commit. If the project is unversioned, set
  it up first (0.1.0, a changelog, the version shown in the UI).
