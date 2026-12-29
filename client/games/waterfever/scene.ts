import * as THREE from 'three';
import { PEGS, RADIUS, TUBE, PEG_RADIUS, PEG_BASE_RADIUS, TANK_DEPTH, type Peg, type Physics } from './physics.ts';
import { NOZZLE_X, NOZZLE_Y, NOZZLE_RADIUS, type JetPulses } from './jets.ts';
import { TANK } from './tank.ts';

export type NearMissArea = Readonly<{top: number; bottom: number}>;
export type TankScene = ReturnType<typeof createScene>;

const ink = 0x20243b;
const waterVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.999, 1.0);
  }`;
const waterFragment = `
  varying vec2 vUv;
  uniform float time, fever, surface, seabed, radius;
  uniform vec2 viewSize;
  uniform sampler2D reef;
  void main() {
    vec2 p = (vUv - vec2(.5, surface)) * viewSize;
    float t = time * .7;
    float wave = .085 * sin(p.x * 2.9 + t) + .041 * sin(p.x * 5.6 - t * 1.6);
    float d = p.y - wave;
    float depth = smoothstep(-8., .6, d);
    vec3 base = mix(vec3(.15,.55,.91), vec3(.35,.93,.95), depth);
    base = mix(base, mix(vec3(.39,.35,.89), vec3(1.,.72,.5),depth), fever * .72);

    // Soft slanting sunbeams and moving ribbons of reflected light.
    float ray = p.x - p.y * .42 + .08 * sin(p.y + t);
    float beams = smoothstep(.66,.79,sin(ray * 2.4 + .3 * sin(t))) +
      smoothstep(.96,.995,cos(ray * 4.8 + sin(t * .8)));
    vec2 a = p * vec2(1.8, 3.1);
    float ripple = sin(a.x + sin(a.y + t)) + cos(a.y * 1.4 - t + sin(a.x + t * .5));
    float caustic = 1. - smoothstep(.02,.23,abs(ripple));
    base += vec3(.12,.08,.05) * beams * depth;
    base += vec3(.13,.08,.06) * caustic * (.2 + depth * depth * .7);
    base += vec3(.15,.08,.03) * (1. - smoothstep(.0,.52,abs(d)));

    vec2 uv = vec2(vUv.x, (vUv.y - seabed) * viewSize.y / 2.6);
    uv.x += sin(time + p.x * 2.) * .003 * uv.y;
    vec4 plants = texture2D(reef,uv);
    base = mix(base, plants.rgb, plants.a);
    // Glass edges align with the physical walls, even in a wide viewport.
    float edge = abs(p.x) - radius;
    base *= 1. - .11 * smoothstep(-.02,.20,edge);
    base += vec3(.35,.21,.12) * (1. - smoothstep(.009,.032,abs(edge)));
    float shine = 1. - smoothstep(.02,.07,abs(edge + .095));
    base += vec3(.37,.2,.12) * shine * smoothstep(.65,.7,cos(d * 2.6 + sign(p.x)));
    float crest = .11 + .06 * sin(p.x * 3. + t);
    base = mix(base, vec3(.79,.98,1.),smoothstep(-.01,.01,d));
    base = mix(base,vec3(1.),1. - smoothstep(.01,.032,abs(d)));
    base = mix(base,vec3(.99,1.,1.),(1.-smoothstep(.005,.024,abs(d - crest))) * smoothstep(.1,.65,cos(p.x * 3. + t)));
    gl_FragColor = vec4(base,1.);
  }`;

function mesh<M extends THREE.Material>(geometry: THREE.BufferGeometry, material: M,
  x: number, y: number, z: number, parent: THREE.Object3D) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

// Draw the distant coral once. Its upper edge is transparent above the seabed.
function reefTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('海底背景初始化失败');
  ctx.fillStyle = '#1772be55';
  ctx.beginPath();
  ctx.moveTo(0, 132);
  ctx.bezierCurveTo(130, 200, 230, 148, 330, 211);
  ctx.bezierCurveTo(560, 195, 730, 228, 1024, 130);
  ctx.lineTo(1024, 256);
  ctx.lineTo(0, 256);
  ctx.fill();
  for (const direction of [1, -1]) {
    ctx.save();
    if (direction < 0) { ctx.translate(1024, 0); ctx.scale(-1, 1); }
    ctx.translate(30, 239);
    ctx.scale(1, direction === 1 ? 1 : .8);
    // Water grass cutouts and coral fans frame the nozzles without covering them.
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate(i * .32 - .56);
      ctx.fillStyle = i % 2 ? '#1d89c6' : '#2eb9c5';
      const h = 100 + (i * 37) % 80;
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.bezierCurveTo(-16,-30, -28,-h + 24, 4,-h);
      ctx.bezierCurveTo(9,-h + 45, 34,-39, 0,0);
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = direction === 1 ? '#f69b98' : '#ffbb8b';
    ctx.lineCap = 'round';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(23,-5); ctx.quadraticCurveTo(35,-48,29,-94);
    ctx.moveTo(31,-48); ctx.quadraticCurveTo(60,-40,60,-75);
    ctx.moveTo(33,-28); ctx.quadraticCurveTo(2,-26,2,-56);
    ctx.moveTo(31,-70); ctx.quadraticCurveTo(13,-66,13,-85);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#166bb8';
  ctx.beginPath(); ctx.moveTo(0,197);
  ctx.bezierCurveTo(170,235,309,205,520,247);
  ctx.bezierCurveTo(710,230,880,232,1024,192);
  ctx.lineTo(1024,256); ctx.lineTo(0,256); ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

function addTank(scene: THREE.Scene) {
  const uniforms = {
    time: { value: 0 }, fever: { value: 0 }, surface: { value: .93 }, seabed: { value: 0 },
    radius: { value: (TANK.right - TANK.left) / 2 },
    viewSize: { value: new THREE.Vector2() }, reef: { value: reefTexture() },
  };
  const water = new THREE.ShaderMaterial({
    vertexShader: waterVertex, fragmentShader: waterFragment, depthWrite: false, uniforms,
  });
  const backdrop = mesh(new THREE.PlaneGeometry(2, 2), water, 0, 0, 0, scene);
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  const dark = new THREE.MeshBasicMaterial({ color: ink });
  const bright = new THREE.MeshBasicMaterial({ color: 0x9de9ff });
  const base = new THREE.CylinderGeometry(PEG_BASE_RADIUS, PEG_BASE_RADIUS, .16, 48);
  const cap = new THREE.CylinderGeometry(PEG_BASE_RADIUS - .038, PEG_BASE_RADIUS - .038, .055, 48);
  const nozzle = new THREE.CylinderGeometry(NOZZLE_RADIUS + .09, .32, .21, 32);
  const rim = new THREE.TorusGeometry(NOZZLE_RADIUS, .042, 8, 32);
  const floor = mesh(new THREE.BoxGeometry(TANK.right - TANK.left, .14, TANK_DEPTH),
    new THREE.MeshBasicMaterial({ color: 0x246798 }), 0, TANK.bottom - .07, 0, scene);
  mesh(new THREE.BoxGeometry(TANK.right - TANK.left, .02, TANK_DEPTH), bright, 0, .065, 0, floor);
  const outline = new THREE.MeshBasicMaterial({ color: ink, side: THREE.BackSide });
  for (const peg of PEGS) {
    const pole = new THREE.MeshPhongMaterial({color: peg.color, shininess: 42, specular: 0xffffff});
    const length = peg.height - peg.base - .08 - PEG_RADIUS * 2;
    const y = (peg.height + peg.base + .08) / 2;
    mesh(base, dark, peg.x, peg.base, 0, scene);
    mesh(cap, pole, peg.x, peg.base + .058, 0, scene);
    mesh(new THREE.CapsuleGeometry(PEG_RADIUS, length, 6, 16), pole, peg.x, y, 0, scene);
    mesh(new THREE.CapsuleGeometry(PEG_RADIUS + .034, length, 6, 16), outline, peg.x, y, 0, scene);
    addPegLabel(scene, peg);
  }
  for (const x of [-NOZZLE_X, NOZZLE_X]) {
    mesh(nozzle, dark, x, NOZZLE_Y - .11, 0, scene);
    const color = new THREE.MeshBasicMaterial({ color: x < 0 ? 0xff776d : 0x63f3ad });
    mesh(rim, color, x, NOZZLE_Y, 0, scene).rotation.x = Math.PI / 2;
  }
  return uniforms;
}

function addPegLabel(scene: THREE.Scene, peg: Peg) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('计分牌初始化失败');
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 106, 48);
  ctx.fillStyle = '#' + peg.color.toString(16).padStart(6, '0');
  ctx.strokeStyle = '#20243b'; ctx.lineWidth = 12;
  ctx.fill(); ctx.stroke();
  ctx.font = '900 86px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#20243b';
  ctx.fillText(String(peg.points), 128, 91);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
  // Keep tips unobstructed and always draw a passing ring in front of the badge.
  label.position.set(peg.x, peg.base - .65, -TANK_DEPTH / 2 - .02);
  label.scale.set(1.2, .6, 1);
  scene.add(label);
}

function createBubbles(scene: THREE.Scene) {
  const count = 200;
  const ambient = 56;
  const positions = new Float32Array(count * 3);
  const seeds = Array.from({ length: count }, () => Math.random());
  const ages = new Float32Array(count).fill(10);
  const emissions = [0, 0];
  function resetAmbient(i: number) {
    positions[i * 3] = TANK.left + seeds[i] * (TANK.right - TANK.left);
    positions[i * 3 + 1] = TANK.bottom + (i * 0.51) % (TANK.top - TANK.bottom);
    positions[i * 3 + 2] = Math.sin(i * 23) * TANK_DEPTH * 0.45;
  }
  for (let i = 0; i < ambient; i++) resetAmbient(i);
  let previousTime = 0;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('diameter', new THREE.Float32BufferAttribute(seeds.map((s, i) =>
    i < ambient ? .04 + .19 * s ** 4 : .07 + .09 * s), 1));
  const size = { value: 6 };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { size },
    vertexShader: `
      uniform float size;
      attribute float diameter;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_PointSize = max(2., size * diameter);
      }`,
    fragmentShader: `
      void main() {
        float d = length(gl_PointCoord - .5);
        float rim = smoothstep(.25,.4,d) * (1. - smoothstep(.41,.5,d));
        float gleam = 1. - smoothstep(.07,.14,length(gl_PointCoord - vec2(.35,.32)));
        gl_FragColor = vec4(.94,1.,1.,rim * .62 + gleam * .82 + .11 * (1. - step(.46,d)));
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  function updateJetBubble(i: number, dt: number, jets: JetPulses) {
    const side = i % 2;
    const offset = i * 3;
    ages[i] += dt;
    if (ages[i] > 1.8 && emissions[side] >= 1) {
      emissions[side]--;
      ages[i] = 0;
      const angle = i * 2.399963;
      const radius = NOZZLE_RADIUS * 0.65 * Math.sqrt(seeds[i]);
      positions[offset] = (side === 0 ? -NOZZLE_X : NOZZLE_X) + Math.cos(angle) * radius;
      positions[offset + 1] = NOZZLE_Y + seeds[i] * 0.025;
      positions[offset + 2] = Math.sin(angle) * radius;
    }
    if (ages[i] > 1.8) { positions[offset + 1] = -1000; return; }
    const point = { x: positions[offset], y: positions[offset + 1], z: positions[offset + 2] };
    // 气泡与圆环采样同一三维流场；仅额外保留气泡自身的微小上浮速度。
    const flow = jets.velocity(point);
    positions[offset] += flow.x * dt;
    positions[offset + 1] = Math.min(TANK.top, positions[offset + 1] + (flow.y + 0.12) * dt);
    positions[offset + 2] += flow.z * dt;
  }
  function update(time: number, jets: JetPulses) {
    const dt = Math.min(time - previousTime, 0.05);
    previousTime = time;
    // 按排水过程陆续产生示踪气泡，避免同一帧全部出生后挤成一个亮点。
    for (let side = 0; side < 2; side++) emissions[side] = Math.min(12, emissions[side] + jets.strength(side) * 200 * dt);
    for (let i = 0; i < count; i++) {
      if (i >= ambient) { updateJetBubble(i, dt, jets); continue; }
      const offset = i * 3;
      const flow = jets.velocity({ x: positions[offset], y: positions[offset + 1], z: positions[offset + 2] });
      positions[offset] += flow.x * dt;
      positions[offset + 1] += (flow.y + 0.18 + seeds[i] * 0.22) * dt;
      positions[offset + 2] += flow.z * dt;
      if (positions[offset + 1] > TANK.top) { resetAmbient(i); positions[offset + 1] = TANK.bottom; }
    }
    geometry.attributes.position.needsUpdate = true;
  }
  return { update, size };
}

export function createScene(container: HTMLElement, physics: Physics) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-6, 6, 4, -4, .1, 60);
  scene.add(new THREE.HemisphereLight(0xfffefe, 0xffe8e5, 1.7));
  const light = new THREE.DirectionalLight(0xfffcfb, 2.15);
  light.position.set(-3, 8, 7);
  scene.add(light);

  const water = addTank(scene);
  const bubbles = createBubbles(scene);
  const ringGeometry = new THREE.TorusGeometry(RADIUS, TUBE, 12, 48);
  // A back-facing shell outlines both the outer rim and the hole in each moving ring.
  const edgeGeometry = new THREE.TorusGeometry(RADIUS, TUBE + .022, 12, 48);
  const edgeMaterial = new THREE.MeshBasicMaterial({ color: ink, side: THREE.BackSide });
  const scoredMaterial = new THREE.MeshBasicMaterial({ color: 0xffffea, side: THREE.BackSide });
  const ringMeshes = physics.rings.map(ring => {
    const color = new THREE.Color(ring.color).offsetHSL(0, .15, -.15);
    const material = new THREE.MeshPhongMaterial({ color, specular: 0xffffff, shininess: 22 });
    const hoop = mesh(ringGeometry, material, 0, 0, 0, scene);
    const edge = mesh(edgeGeometry, edgeMaterial, 0, 0, 0, hoop);
    return { hoop, edge };
  });

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  container.appendChild(renderer.domElement);
  const area = { top: 0, bottom: 0 };
  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const pitch = .35;
    const span = (TANK.top - TANK.bottom) * Math.cos(pitch) + TANK_DEPTH * Math.sin(pitch);
    const viewHeight = Math.max(span + 1.15, (TANK.right - TANK.left + .3) / aspect);
    const extra = viewHeight - span;
    const centerY = (TANK.bottom + TANK.top) / 2 + Math.min(.29, extra * .24) / Math.cos(pitch);
    camera.position.set(0, centerY + 17 * Math.tan(pitch), 17);
    camera.lookAt(0, centerY, 0);
    camera.left = -viewHeight * aspect / 2;
    camera.right = -camera.left;
    camera.top = viewHeight / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height);
    const top = project({ x: 0, y: TANK.top, z: -TANK_DEPTH / 2 }).y;
    area.bottom = Math.max(30, top);
    water.surface.value = 1 - (top - 3) / height;
    water.seabed.value = Math.max(0, (extra / 2 - .78) / viewHeight);
    water.viewSize.value.set(viewHeight * aspect, viewHeight);
    bubbles.size.value = renderer.getPixelRatio() * height / viewHeight;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  function render(time: number, jets: JetPulses, fever: boolean, preview: boolean) {
    water.time.value = time;
    water.fever.value += ((fever ? 1 : 0) - water.fever.value) * .06;
    bubbles.update(time, jets);
    for (let i = 0; i < physics.rings.length; i++) {
      const ring = physics.rings[i];
      const { hoop, edge } = ringMeshes[i];
      hoop.position.copy(ring.body.translation());
      hoop.quaternion.copy(ring.body.rotation());
      if (preview) {
        hoop.position.y += Math.sin(time * .6 + i) * .12;
        // The idle display shows the holes. As soon as play starts Rapier owns the full pose.
        hoop.rotation.set(1.69 + Math.sin(time * .7 + i) * .17, Math.sin(time * .4 + i * 5) * .42, 0);
      }
      edge.material = ring.scored ? scoredMaterial : edgeMaterial;
    }
    renderer.render(scene, camera);
  }

  function project(position: {x: number; y: number; z: number}) {
    const p = new THREE.Vector3(position.x, position.y, position.z).project(camera);
    return { x: (p.x + 1) / 2 * container.clientWidth, y: (-p.y + 1) / 2 * container.clientHeight };
  }

  function dispose() {
    observer.disconnect();
    const materials = new Set<THREE.Material>([edgeMaterial, scoredMaterial]);
    const geometries = new Set<THREE.BufferGeometry>();
    scene.traverse(item => {
      if (item instanceof THREE.Mesh || item instanceof THREE.Points || item instanceof THREE.Sprite) {
        if (Array.isArray(item.material)) item.material.forEach(mat => materials.add(mat));
        else materials.add(item.material);
        geometries.add(item.geometry);
      }
    });
    materials.forEach(material => {
      if (material instanceof THREE.SpriteMaterial) material.map?.dispose();
      material.dispose();
    });
    geometries.forEach(geometry => geometry.dispose());
    water.reef.value.dispose();
    scene.clear();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }
  return { render, project, nearMissArea: (): NearMissArea => area, dispose };
}
