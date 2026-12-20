// Generated lighting environments (no network / HDR files needed) + optional HDR/EXR/LDR URLs.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const ENVIRONMENTS = {
  studio: { label: 'Studio', background: '#1d267d' },
  outdoor: { label: 'Outdoor', background: null },
  garage: { label: 'Garage', background: '#0c134f' },
};

/** Procedural sky: gradient dome, bright sun, darker ground. */
function outdoorScene() {
  const scene = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 64, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      zenith: { value: new THREE.Color('#3f7fd6') },
      horizon: { value: new THREE.Color('#dfe9f2') },
      ground: { value: new THREE.Color('#4a4740') },
      sunDir: { value: new THREE.Vector3(0.45, 0.62, 0.64).normalize() },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 zenith; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 sky = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.55));
        vec3 gnd = mix(horizon * 0.7, ground, pow(clamp(-h, 0.0, 1.0), 0.35));
        vec3 col = h >= 0.0 ? sky : gnd;
        float s = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.95, 0.85) * (pow(s, 900.0) * 60.0 + pow(s, 12.0) * 0.6);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(geo, mat));
  return scene;
}

/** Dark room with long overhead light strips and a wall softbox. */
function garageScene() {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(24, 8, 24), new THREE.MeshBasicMaterial({ color: 0x1d1e21, side: THREE.BackSide }));
  room.position.y = 3.5;
  scene.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({ color: 0x2a2a2c }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.49;
  scene.add(floor);
  const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(9) });
  for (let i = -2; i <= 2; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 14), stripMat);
    strip.position.set(i * 2.4, 7.3, 0);
    scene.add(strip);
  }
  const box = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.96, 0.9).multiplyScalar(3) }));
  box.position.set(0, 3, -11.9);
  scene.add(box);
  return scene;
}

/**
 * Builds an environment. Returns { envMap, background, dispose }.
 * name: 'studio' | 'outdoor' | 'garage' | URL (.hdr, .exr, .jpg, .png, .webp)
 */
export async function buildEnvironment(name, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    if (name === 'studio') {
      const room = new RoomEnvironment();
      const rt = pmrem.fromScene(room, 0.04);
      room.dispose?.();
      return { envMap: rt.texture, background: new THREE.Color(ENVIRONMENTS.studio.background), dispose: () => rt.dispose() };
    }
    if (name === 'outdoor') {
      const rt = pmrem.fromScene(outdoorScene(), 0.0);
      return { envMap: rt.texture, background: rt.texture, backgroundBlurriness: 0.35, dispose: () => rt.dispose() };
    }
    if (name === 'garage') {
      const rt = pmrem.fromScene(garageScene(), 0.02);
      return { envMap: rt.texture, background: new THREE.Color(ENVIRONMENTS.garage.background), dispose: () => rt.dispose() };
    }
    // URL
    const lower = name.toLowerCase();
    const ext = (e) => new RegExp(`\\.${e}($|[?#])`).test(lower);
    let tex;
    if (ext('hdr')) {
      const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
      tex = await new HDRLoader().loadAsync(name);
    } else if (ext('exr')) {
      const { EXRLoader } = await import('three/addons/loaders/EXRLoader.js');
      tex = await new EXRLoader().loadAsync(name);
    } else {
      tex = await new THREE.TextureLoader().loadAsync(name);
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const rt = pmrem.fromEquirectangular(tex);
    return { envMap: rt.texture, background: tex, backgroundBlurriness: 0.2, dispose: () => { rt.dispose(); tex.dispose(); } };
  } finally {
    pmrem.dispose();
  }
}
