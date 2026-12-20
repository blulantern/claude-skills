// Silhouette envelopes from blueprint views (all values mm).
// envelope(view, axis, bins) -> [{t, min, max}] : for each bin along `axis`, the min/max of the other axis.

export function envelope(view, { along = 0, bins = 120, exclude = () => false } = {}) {
  const across = 1 - along;
  const [lo, hi] = Object.values(view.extent)[along];
  const step = (hi - lo) / bins;
  const out = Array.from({ length: bins + 1 }, (_, i) => ({ t: lo + i * step, min: Infinity, max: -Infinity }));
  for (const pl of view.polylines) {
    for (let k = 0; k < pl.length; k++) {
      // densify segments so long straight lines contribute to every bin they cross
      const a = pl[k], b = pl[k + 1] || pl[k];
      const n = Math.max(1, Math.ceil(Math.abs(b[along] - a[along]) / (step / 2)));
      for (let s = 0; s <= n; s++) {
        const p = [a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n];
        if (exclude(p)) continue;
        const i = Math.round((p[along] - lo) / step);
        const o = out[i];
        if (!o) continue;
        o.min = Math.min(o.min, p[across]);
        o.max = Math.max(o.max, p[across]);
      }
    }
  }
  // fill empty bins by linear interpolation
  for (const key of ['min', 'max']) {
    for (let i = 0; i < out.length; i++) {
      if (Number.isFinite(out[i][key])) continue;
      let a = i - 1; while (a >= 0 && !Number.isFinite(out[a][key])) a--;
      let b = i + 1; while (b < out.length && !Number.isFinite(out[b][key])) b++;
      out[i][key] = a < 0 ? out[b]?.[key] ?? 0 : b >= out.length ? out[a][key] : out[a][key] + ((out[b][key] - out[a][key]) * (i - a)) / (b - a);
    }
  }
  return out;
}

// Sample a piecewise-linear table [{t, value}] at t.
export function sample(table, t, key) {
  if (t <= table[0].t) return table[0][key];
  if (t >= table.at(-1).t) return table.at(-1)[key];
  let i = 1; while (table[i].t < t) i++;
  const a = table[i - 1], b = table[i], f = (t - a.t) / (b.t - a.t);
  return a[key] + (b[key] - a[key]) * f;
}

export function smooth(table, key, radius = 2) {
  return table.map((row, i) => {
    let s = 0, n = 0;
    for (let k = -radius; k <= radius; k++) { const r = table[i + k]; if (r) { s += r[key]; n++; } }
    return { ...row, [key]: s / n };
  });
}
