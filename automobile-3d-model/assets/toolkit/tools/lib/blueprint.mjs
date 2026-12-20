// Blueprint (ingest/blueprint.json) -> spec-frame mapping helpers.
// Side/top views use u = mm rearward from the front-most point; spec X = mapU(u) via piecewise
// anchors (bumper, axles, bumper) so labelled lengths and the chosen wheelbase both hold.
import fs from 'node:fs';
import path from 'node:path';
import { interp } from './geom.mjs';
import { envelope } from './profiles.mjs';

export function loadBlueprint(modelDir, cfg) {
  const bp = JSON.parse(fs.readFileSync(path.join(modelDir, cfg.file), 'utf8'));
  const anchors = cfg.x_anchors_side_u; // [[u, X], ...] sorted by u
  const inv = anchors.map(([u, x]) => [-x, u]).sort((a, b) => a[0] - b[0]);
  const mapU = (u) => interp(anchors, u);
  const invX = (x) => interp(inv, -x);
  // top-view u -> side-view u: a linear scale, or a piecewise table [[uTop, uSide], ...] when the plan view comes
  // from another drawing whose axles sit elsewhere (e.g. a press-kit plan trace vs a stretched DWG side view)
  const topMap = cfg.top_u_map ? [...cfg.top_u_map].sort((a, b) => a[0] - b[0]) : null;
  const topU = topMap ? (uTop) => interp(topMap, uTop) : (uTop) => uTop * (cfg.top_u_scale ?? 1);

  const views = bp.views;

  // Plan half-width table from the top view, in spec X, with excluded u ranges (mirrors) bridged.
  function planHalfTable(bins = 160, exclude = []) {
    const env = envelope(views.top, { along: 0, bins });
    const rows = env
      .map((r) => ({ u: topU(r.t), half: Math.max(Math.abs(r.min), Math.abs(r.max)) }))
      .filter((r) => !exclude.some(([a, b]) => r.u >= a && r.u <= b));
    return rows.map((r) => [r.u, r.half]);
  }

  // Normalised front-view cross-section: half-width vs height, ignoring tyres below `ignoreBelow`.
  function frontProfile(bins = 80) {
    const env = envelope(views.front, { along: 1, bins });
    return env.map((r) => [r.t, Math.max(Math.abs(r.min), Math.abs(r.max))]);
  }

  // Map a side-view polyline point to spec (X, Y).
  const sideToXY = ([u, v]) => [mapU(u), v];
  // Top view (u, w) -> spec (X, Z)
  const topToXZ = ([u, w]) => [mapU(topU(u)), w];

  return { bp, views, mapU, invX, topU, planHalfTable, frontProfile, sideToXY, topToXZ };
}
