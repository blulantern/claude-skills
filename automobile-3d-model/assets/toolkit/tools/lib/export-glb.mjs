// Node-side GLB export via three.js GLTFExporter (with the minimal browser polyfills it needs).
import fs from 'node:fs';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) { blob.arrayBuffer().then((buf) => { this.result = buf; this.onloadend?.({ target: this }); this.onload?.({ target: this }); }); }
    readAsDataURL(blob) { blob.arrayBuffer().then((buf) => { this.result = `data:${blob.type || 'application/octet-stream'};base64,` + Buffer.from(buf).toString('base64'); this.onloadend?.({ target: this }); this.onload?.({ target: this }); }); }
  };
}

export async function exportGLB(object, outPath) {
  const exporter = new GLTFExporter();
  const buf = await exporter.parseAsync(object, { binary: true, onlyVisible: false, includeCustomExtensions: true });
  fs.writeFileSync(outPath, Buffer.from(buf));
  return fs.statSync(outPath).size;
}
