// Assembly simulation: compiles spec.assembly_sequence into a deterministic timeline. Pure data (no three.js state);
// VehicleViewer applies it to the scene (see viewer.js, "assembly simulation").
//
// Timeline (seconds at 1x): every stage starts with a short title hold (STAGE_GAP_S), then its parts fly in one after
// another, each for the stage's per_part_s. A part is pending (hidden) while time <= its start, in flight while
// start < time < end, and installed (exact home transform) from its end on. The "current" part is the last part of the
// current stage whose start is strictly before the time, so a time equal to a part's end still reports that part.

export const ASSEMBLY_DEFAULTS = Object.freeze({ from_mm: [0, 1500, 0], per_part_s: 0.35 });
export const STAGE_GAP_S = 0.6;
export const REMAINING_STAGE = Object.freeze({ id: 'remaining', name: 'Remaining parts', description: 'Parts not listed in any plant stage.' });

const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/**
 * compileAssembly(sequence, { partIds, present, exclude, cameraOk }) -> { stages, items, duration, warnings }
 *   sequence: spec.assembly_sequence (anything else is treated as empty)
 *   partIds:  every part id of the model, in spec order (the "Remaining parts" order)
 *   present:  Set of part ids that exist in the GLB; others are reported per stage as `missing`
 *   exclude:  Set of part ids left out of the build (non-current part variants)
 *   cameraOk: (name) => boolean, validates a stage camera preset
 * A part listed in several stages is installed in the first one only.
 */
export function compileAssembly(sequence, { partIds, present, exclude = new Set(), cameraOk = () => true }) {
  const warnings = [];
  const seen = new Set();
  const stages = [];
  const src = Array.isArray(sequence) ? sequence : [];
  if (sequence !== undefined && sequence !== null && !Array.isArray(sequence)) warnings.push('assembly_sequence must be an array');
  src.forEach((s, i) => {
    if (!s || typeof s !== 'object' || !Array.isArray(s.parts)) { warnings.push(`assembly_sequence[${i}]: needs a parts array`); return; }
    const id = typeof s.id === 'string' && s.id ? s.id : `stage-${i + 1}`;
    const per = typeof s.per_part_s === 'number' && Number.isFinite(s.per_part_s) && s.per_part_s > 0 ? s.per_part_s : ASSEMBLY_DEFAULTS.per_part_s;
    if (s.per_part_s !== undefined && per !== s.per_part_s) warnings.push(`${id}: per_part_s must be a positive number`);
    if (s.from_mm !== undefined && !isVec3(s.from_mm)) warnings.push(`${id}: from_mm must be [x, y, z] in mm`);
    let camera = typeof s.camera === 'string' && s.camera ? s.camera : null;
    if (camera && !cameraOk(camera)) { warnings.push(`${id}: unknown camera preset "${camera}"`); camera = null; }
    const parts = [], missing = [];
    for (const pid of s.parts) {
      if (typeof pid !== 'string') continue;
      if (!present.has(pid)) { if (!missing.includes(pid)) missing.push(pid); continue; }
      if (seen.has(pid) || exclude.has(pid)) continue;
      seen.add(pid);
      parts.push(pid);
    }
    stages.push({
      id, stage: Number.isFinite(s.stage) ? s.stage : stages.length + 1, name: typeof s.name === 'string' && s.name ? s.name : id,
      description: typeof s.description === 'string' ? s.description : '', camera,
      from_mm: isVec3(s.from_mm) ? [...s.from_mm] : [...ASSEMBLY_DEFAULTS.from_mm], per_part_s: per, parts, missing, derived: false,
    });
  });
  const rest = partIds.filter((pid) => present.has(pid) && !seen.has(pid) && !exclude.has(pid));
  if (rest.length) {
    stages.push({ ...REMAINING_STAGE, stage: stages.length + 1, camera: null, from_mm: [...ASSEMBLY_DEFAULTS.from_mm],
      per_part_s: ASSEMBLY_DEFAULTS.per_part_s, parts: rest, missing: [], derived: true });
  }
  // timeline
  const items = [];
  let t = 0;
  stages.forEach((s, si) => {
    s.index = si;
    s.start = t;
    t += STAGE_GAP_S;
    s.parts.forEach((pid, pi) => {
      items.push({ partId: pid, stageIndex: si, indexInStage: pi, index: items.length, start: t, end: t + s.per_part_s, from_mm: s.from_mm });
      t += s.per_part_s;
    });
    s.end = t;
  });
  return { stages, items, duration: Math.max(t, 1e-6), warnings };
}

/** Last index i with keyOf(arr[i]) < t (strict), or -1. arr sorted by key. */
function lastBefore(arr, t, keyOf, strict) {
  let lo = 0, hi = arr.length - 1, r = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const k = keyOf(arr[mid]);
    if (strict ? k < t : k <= t) { r = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return r;
}

/** Where the timeline is at `time` (seconds): { stageIndex, itemIndex } (itemIndex -1 during a stage's title hold). */
export function locate(plan, time) {
  if (!plan.stages.length) return { stageIndex: -1, itemIndex: -1 };
  // A part that is in flight or has just landed (time <= its end) is current and defines the stage. Otherwise the
  // stage is the last one that has started, and during its title hold no part is current.
  const ii = lastBefore(plan.items, time, (it) => it.start, true);
  if (ii >= 0 && time <= plan.items[ii].end) return { stageIndex: plan.items[ii].stageIndex, itemIndex: ii };
  const si = Math.max(0, lastBefore(plan.stages, time, (s) => s.start, false));
  return { stageIndex: si, itemIndex: ii >= 0 && plan.items[ii].stageIndex === si ? ii : -1 };
}

export const easeOutCubic = (k) => 1 - Math.pow(1 - k, 3);
