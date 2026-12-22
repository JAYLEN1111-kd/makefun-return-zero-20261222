// Return Desk Zero — real 3D room. Original Blender geometry (blender_scene.py
// -> models/*.glb), loaded with vendored Three.js (game/vendor/*.min.js, the
// kit's vendored-library route). Movable mechanisms are separate models with
// pivots: diverter wheel, lever arm, door panel, stamp head, scale needle,
// calibration knob, receipt, parcel. Puzzle logic lives in state.js, untouched.
const THREE = window.__THREE;
const GLTFLoader = window.__GLTFLoader;
const FILES = ['room', 'parcel', 'scale', 'stamp', 'diverter', 'embosser',
  'receipt', 'keypad', 'door', 'lever'];
// Blender (x, y-depth, z-up) -> three (x, z, -y). Parcel waypoints in three space.
const PARCEL_HOME = [-1.15, 0.79, 0.55];
const PARCEL_SCALE = [-3.1, 1.46, -1.35];
const PARCEL_TRACK = [2.6, 0.79, 0.55];
const PARCEL_EXIT = [-4.7, 0.79, 0.55];
// Round 4 (independent, after private quality review): the parcel physically
// visits each station instead of teleporting; camera leans toward the work.
const PARCEL_STAMP = [0.15, 1.19, -1.32];
const PARCEL_DIVERTER = [1.55, 0.79, 0.55];
const PARCEL_EMBOSSER = [3.0, 0.79, 0.55];
const STAGE_POS = [PARCEL_HOME, PARCEL_HOME, PARCEL_SCALE, PARCEL_STAMP,
  PARCEL_DIVERTER, PARCEL_EMBOSSER, PARCEL_TRACK, PARCEL_TRACK,
  PARCEL_EXIT, PARCEL_EXIT]; // round 5: identify + seal-record stages
const STAGE_CAM_X = [-1.6, -1.6, -2.4, -0.4, 0.9, 2.2, 2.6, 2.6, 0.2, 0.2];

export function createScene3D() {
  const api = { ready: false, error: null, nodes: {}, pick: () => null,
    update: () => {}, project: () => null, resize: () => {}, stats: () => ({}) };
  if (!THREE || !GLTFLoader) { api.error = 'three.js vendor bundle missing'; return api; }
  const canvas = document.createElement('canvas');
  canvas.id = 'gl';
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;';
  document.body.prepend(canvas);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (e) { api.error = String(e); canvas.remove(); return api; }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); api.ready = false; api.error = 'webgl context lost';
    canvas.remove(); // main.js falls back to the 2D room
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x172036);
  scene.fog = new THREE.Fog(0x2a3350, 16, 30);
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 60);
  camera.position.set(0.15, 4.35, 9.4);
  camera.lookAt(0.1, 1.45, -0.6);

  // Three lamp pools: warm key, neutral fill, cool rim at the door.
  scene.add(new THREE.HemisphereLight(0xfff2d8, 0x33415e, 0.55));
  const key = new THREE.PointLight(0xffd9a0, 60, 20, 1.8);
  key.position.set(-2.6, 3.9, -0.4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); scene.add(key);
  const fill = new THREE.PointLight(0xfff0d0, 34, 20, 1.8);
  fill.position.set(0.2, 3.9, 1.6); scene.add(fill);
  const rim = new THREE.PointLight(0xa9c4ff, 42, 16, 1.8);
  rim.position.set(3.6, 3.6, -0.6); rim.castShadow = true;
  rim.shadow.mapSize.set(1024, 1024); scene.add(rim);

  const roots = {};
  const loader = new GLTFLoader();
  let loaded = 0;
  const embedded = window.__GLB_B64 || null;
  function onLoad(name, gltf) {
    const root = gltf.scene;
    root.name = name;
    root.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
      if (o.name) api.nodes[o.name] = o;
    });
    scene.add(root); roots[name] = root;
    loaded += 1;
    if (loaded === FILES.length) {
      api.ready = true;
      if (api.nodes['void-mark']) api.nodes['void-mark'].visible = false;
      if (roots.receipt) { roots.receipt.traverse((o) => { o.visible = true; }); roots.receipt.visible = false; }
    }
  }
  for (const name of FILES) {
    if (embedded && embedded[name]) {
      const bin = atob(embedded[name]);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      loader.parse(buf.buffer, '', (g) => onLoad(name, g),
        (e) => { api.error = `${name}: ${e.message || e}`; });
    } else {
      loader.load(`./models/${name}.glb`, (g) => onLoad(name, g), undefined,
        (e) => { api.error = `${name}: ${e.message || e}`; });
    }
  }

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  api.pick = (clientX, clientY) => {
    if (!api.ready) return null;
    ndc.set((clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(Object.values(roots), true);
    if (!hits.length) return null;
    let o = hits[0].object;
    const chain = [];
    while (o) { chain.push(o.name); o = o.parent; }
    return chain;
  };
  const v = new THREE.Vector3();
  api.project = (name) => {
    const o = api.nodes[name] || roots[name];
    if (!o) return null;
    o.getWorldPosition(v); v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * 1280, y: (-v.y * 0.5 + 0.5) * 720 };
  };
  api.resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  api.resize();

  const ease = (p) => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);
  const lerp3 = (a, b, p) => a.map((x, i) => x + (b[i] - x) * p);
  let frames = 0, frameMsTotal = 0;
  api.stats = () => ({
    ready: api.ready, error: api.error,
    triangles: renderer.info.render.triangles,
    drawCalls: renderer.info.render.calls,
    avgRenderMs: frames ? +(frameMsTotal / frames).toFixed(3) : null,
  });

  // Drive every mechanism from puzzle state + feedback; no logic here.
  api.update = (g, t, opts) => {
    if (!api.ready) return;
    const { animP, feedbackAge, reducedMotion, introP, parcelAnim, leverDragP } = opts;
    const n = api.nodes;
    const bounce = (kind, dur, amp) => (g.feedback === kind && feedbackAge < dur && !reducedMotion)
      ? Math.sin(feedbackAge / 38) * amp : 0;
    // parcel: intro slide, then it travels station to station (damped, with a
    // small lift when crossing between bench and track), then the return ride
    if (!api._parcelPos) api._parcelPos = [...PARCEL_HOME];
    let target = STAGE_POS[g.stage] || PARCEL_HOME;
    if (g.stage === 0 && introP < 1) target = lerp3([-4.6, 0.79, 0.55], PARCEL_HOME, ease(introP));
    if (g.stage >= 8) {
      const p = reducedMotion ? 1 : ease(parcelAnim);
      target = p < 0.3 ? lerp3(PARCEL_TRACK, [0.4, 0.79, 0.55], ease(p / 0.3))
        : lerp3([0.4, 0.79, 0.55], PARCEL_EXIT, ease((p - 0.3) / 0.7));
      api._parcelPos = [...target];
    } else if (reducedMotion) api._parcelPos = [...target];
    else {
      const k = 0.045;
      const prev = api._parcelPos;
      api._parcelPos = prev.map((v, i) => v + (target[i] - v) * k);
      const dist = Math.hypot(target[0]-prev[0], target[2]-prev[2]);
      api._parcelPos[1] += Math.min(0.35, dist * 0.12);
    }
    roots.parcel.position.set(api._parcelPos[0], api._parcelPos[1], api._parcelPos[2]);
    // camera leans toward the active station; door rim light blooms at the end
    const camTargetX = 0.15 + (STAGE_CAM_X[g.stage] || 0) * 0.16;
    camera.position.x += (camTargetX - camera.position.x) * (reducedMotion ? 1 : 0.03);
    camera.lookAt(camera.position.x * 0.55, 1.45, -0.6);
    rim.intensity = g.stage >= 8 ? 42 + parcelAnim * 55 : 42;
    if (n['void-mark']) n['void-mark'].visible = g.stage >= 4;
    // scale needle + knob
    if (n['scale-needle']) {
      const target = g.stage === 0 ? -0.7 : g.stage === 1 ? 0 : 0.85;
      n['scale-needle'].rotation.z = target + bounce('needle', 700, 0.25);
    }
    if (n['calibrate-knob']) n['calibrate-knob'].rotation.z = g.stage === 0 ? -0.6 : 0.6;
    // stamp head presses down on void, blocked bounce before that
    if (n['stamp-head']) {
      const p = animP('void-label', 500);
      const dip = g.stage >= 4 ? Math.sin(Math.min(1, p) * Math.PI) * 0.34 : 0;
      n['stamp-head'].position.y = -dip + bounce('stamp-block', 600, 0.03);
    }
    // diverter wheel turns 180 degrees to reverse; bounces back if refused
    if (n['diverter-wheel']) {
      const p = g.stage >= 5 ? ease(animP('reverse-track', 750)) : 0;
      n['diverter-wheel'].rotation.z = -Math.PI * p + bounce('diverter-bounce', 550, 0.16);
    }
    for (let i = 0; i < 5; i++) {
      const a = n[`arrow${i}`];
      if (a) a.rotation.y = g.stage >= 5 ? Math.PI : 0;
    }
    // receipt rises from the embosser once punched; blank eject feedback
    if (roots.receipt) {
      roots.receipt.visible = g.stage >= 6;
      const p = ease(animP('emboss-receipt', 650));
      roots.receipt.position.y = reducedMotion ? 0 : -(1 - p) * 0.4;
    }
    // keypad keys dip; lock shake on wrong code
    for (let i = 1; i <= 4; i++) {
      const k = n[`key-${i}`];
      if (k) k.position.y = (g.feedback === 'lock-spring' && feedbackAge < 300) ? -0.02 : 0;
    }
    // lever arm: locked still, drags with the hand, thrown at the end
    if (n['lever-arm']) {
      const thrown = g.stage >= 8 ? 1 : 0;
      const drag = leverDragP || 0;
      n['lever-arm'].rotation.x = (thrown || drag) * 0.95
        + bounce('lever-stuck', 450, 0.02);
    }
    // door panel slides aside as the parcel returns
    if (n['door-panel']) {
      const p = g.doorOpen ? ease(Math.min(1, parcelAnim * 1.5)) : 0; // door waits for ledger zero
      n['door-panel'].position.x = -0.92 * p;
    }
    const t0 = performance.now();
    renderer.render(scene, camera);
    frameMsTotal += performance.now() - t0; frames += 1;
  };
  return api;
}
