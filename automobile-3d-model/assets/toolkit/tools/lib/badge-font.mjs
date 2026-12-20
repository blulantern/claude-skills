// Geometric stroke font for procedural badges (roundel letters, model wordmarks).
// Each glyph is a list of stroke centre-lines in em units: the centre-line box is 1 high (x from 0 to `w`),
// so a run set at cap height H with stroke S scales the glyph by (H - S) and lifts it by S/2: the inked
// extent is then exactly H. `closed: true` marks a loop. Lower-case glyphs use an x-height of X_HEIGHT.
// This is glyph shape data (like a font file), not vehicle data; sizes, weights and spacing come from spec.json.

export const X_HEIGHT = 0.7;

const arc = (cx, cy, rx, ry, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, k) => {
  const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180;
  return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
});
// rounded rectangle loop (x0,y0)-(x1,y1), corner radius r, counter-clockwise from the bottom edge
const rrect = (x0, y0, x1, y1, r, n = 6) => [
  ...arc(x1 - r, y0 + r, r, r, -90, 0, n), ...arc(x1 - r, y1 - r, r, r, 0, 90, n),
  ...arc(x0 + r, y1 - r, r, r, 90, 180, n), ...arc(x0 + r, y0 + r, r, r, 180, 270, n),
];
const open = (points) => ({ points, closed: false });
const sq = (points) => ({ points, closed: false, square: true }); // square caps: ends extended by half the stroke (clean corners)
const loop = (points) => ({ points, closed: true });
const X = X_HEIGHT;

export const GLYPHS = {
  ' ': { w: 0.32, strokes: [] },
  B: { w: 0.6, strokes: [
    sq([[0, 0], [0, 1]]),
    sq([[0, 1], [0.34, 1], ...arc(0.34, 0.765, 0.235, 0.235, 90, -90), [0, 0.53]]),
    sq([[0, 0.53], [0.355, 0.53], ...arc(0.355, 0.265, 0.245, 0.265, 90, -90), [0, 0]]),
  ] },
  D: { w: 0.66, strokes: [sq([[0, 0], [0, 1], [0.22, 1], ...arc(0.22, 0.5, 0.44, 0.5, 90, -90, 20), [0, 0]])] },
  M: { w: 0.78, strokes: [open([[0, 0], [0, 1], [0.39, 0.3], [0.78, 1], [0.78, 0]])] },
  W: { w: 1.0, strokes: [open([[0, 1], [0.22, 0], [0.5, 0.78], [0.78, 0], [1, 1]])] },
  X: { w: 0.74, strokes: [open([[0, 0], [0.74, 1]]), open([[0, 1], [0.74, 0]])] },
  '|': { w: 0, strokes: [open([[0, 0], [0, 1]])] }, // M-stripe bar (slanted by the run's slant)
  i: { w: 0, strokes: [open([[0, 0], [0, X]]), open([[0, 0.9], [0, 1]])] },
  r: { w: 0.34, strokes: [open([[0, 0], [0, X]]), open([[0, X * 0.55], ...arc(0.34, X * 0.55, 0.34, X * 0.45, 180, 90, 8)])] },
  v: { w: 0.56, strokes: [open([[0, X], [0.28, 0], [0.56, X]])] },
  e: { w: 0.56, strokes: [open([[0.03, X * 0.5], [0.56, X * 0.5], ...arc(0.28, X * 0.5, 0.28, X * 0.5, 0, 320, 18)])] },
  0: { w: 0.6, strokes: [loop(rrect(0, 0, 0.6, 1, 0.22))] },
  6: { w: 0.6, strokes: [loop(rrect(0, 0, 0.6, 0.56, 0.2)), open([[0, 0.3], [0, 0.78], ...arc(0.22, 0.78, 0.22, 0.22, 180, 90, 6), [0.6, 1]])] },
  7: { w: 0.58, strokes: [{ ...open([[0, 1], [0.58, 1], [0.2, 0]]), square_start: true }] },
};

// Lay out a string on a straight baseline. Returns [{ glyph, x }] with x = the glyph's left edge (em),
// tracking = extra gap between glyphs (em), plus the run's total width (em).
export function layoutLine(text, tracking = 0.15) {
  const out = [];
  let x = 0;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) throw new Error(`badge-font: no glyph for '${ch}'`);
    out.push({ ch, glyph: g, x });
    x += g.w + tracking;
  }
  return { glyphs: out, width: Math.max(0, x - tracking) };
}
