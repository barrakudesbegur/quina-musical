import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const el = (id) => document.getElementById(id);
const canvas = el('model');
const { body, rounds } = JSON.parse(el('assets').textContent);
el('assets').remove();

async function unpack({ data, count, bits, vertices }) {
  const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
  const raw = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const Index = bits === 2 ? Uint16Array : Uint32Array;
  const geometry = new T.BufferGeometry();
  geometry.setIndex(new T.BufferAttribute(new Index(raw, 0, count), 1));
  const coords = new Int16Array(raw, count * bits, vertices * 3);
  geometry.setAttribute(
    'position',
    new T.BufferAttribute(
      Float32Array.from(coords, (n) => n / 700),
      3,
    ),
  );
  geometry.setAttribute(
    'normal',
    new T.BufferAttribute(new Int8Array(raw, count * bits + coords.byteLength, vertices * 3), 3, true),
  );
  geometry.setAttribute(
    'occlusion',
    new T.BufferAttribute(new Uint8Array(raw, raw.byteLength - vertices), 1, true),
  );
  return geometry;
}

function finish(base) {
  const mat = new T.MeshStandardMaterial({
    color: base ? 0x18191d : 0xe79b24,
    metalness: base ? 0.0 : 0.18,
    roughness: base ? 0.74 : 0.64,
  });
  // A subtle bump at print height only where one layer spans enough pixels.
  // Fade under minification to avoid shimmering on a phone.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.layers = layers;
    shader.vertexShader =
      'attribute float occlusion; varying float ao; varying vec3 printUp; varying float printY;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n ao=occlusion; printY=position.y+41.865; printUp=modelViewMatrix[1].xyz;',
      );
    shader.fragmentShader =
      'varying float ao; varying vec3 printUp; varying float printY; uniform float layers;\n' +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        float t = (printY - .2) / .20;
        float visibility = 1. - smoothstep(.16,.68,fwidth(t));
        vec3 up = normalize(printUp);
        normal = normalize(normal + .21 * layers * visibility * sin(6.2831853*t) * up);
      `,
        )
        .replace('#include <opaque_fragment>', 'outgoingLight *= pow(ao,1.25);\n#include <opaque_fragment>');
  };
  return mat;
}
const layers = { value: 1 };

async function openViewer() {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.91;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
  camera.position.z = 200;
  camera.updateMatrixWorld();
  const group = new T.Group();
  scene.add(group);

  const environment = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(environment, 0.04).texture;
  scene.environmentIntensity = 0.41;
  environment.dispose();
  pmrem.dispose();
  const key = new T.DirectionalLight(0xfff6e5, 2.5);
  key.position.set(-80, 115, 82);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 1, far: 300 });
  key.shadow.normalBias = 0.11;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const edge = new T.DirectionalLight(0xfff1de, 1.85);
  edge.position.set(1, 1, -0.7);
  scene.add(key, edge, new T.HemisphereLight(0xfff8eb, 0xe7d9bb, 0.36));
  const gold = finish(false);
  const geometries = await Promise.all([...body, ...rounds].map(unpack));
  const meshes = geometries.map((geometry, i) => {
    const mesh = new T.Mesh(geometry, i === 0 ? finish(true) : gold);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.visible = i < body.length;
    group.add(mesh);
    return mesh;
  });

  // Soft contact on the virtual tabletop. Hide the shadow when inspecting underneath.
  const pad = document.createElement('canvas');
  pad.width = pad.height = 128;
  const ctx = pad.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, '#2e2015a8');
  gradient.addColorStop(0.52, '#2e20156b');
  gradient.addColorStop(1, '#2e201500');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(99, 99),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(pad), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -41.91;
  group.add(shadow);

  const round = el('round');
  for (const { label } of rounds)
    round.add(new Option(/^\d+$/.test(label) ? 'Quina ' + label : label, label));
  function choose(i) {
    round.selectedIndex = (i + rounds.length) % rounds.length;
    meshes.slice(body.length).forEach((m, j) => {
      m.visible = j === round.selectedIndex;
    });
    redraw();
  }
  el('prev').onclick = () => choose(round.selectedIndex - 1);
  el('next').onclick = () => choose(round.selectedIndex + 1);
  round.onchange = () => choose(round.selectedIndex);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const settings = el('settings');
  const touches = new Map();
  const ray = new T.Raycaster();
  const offset = new T.Vector3();
  const home = 0.15;
  let yaw = 0.08,
    pitch = home,
    zoom = 1,
    scale = 1,
    width,
    height;
  let frame = 0,
    last = 0,
    returnAt = 0,
    lastDrag = 0,
    turn = 1,
    vx = 0,
    vy = 0,
    spinning = !reduced.matches;
  function redraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = 0;
    const dt = T.MathUtils.clamp((now - last) / 1000, 0, 0.06);
    last = now;
    const idle = !touches.size && !settings.matches(':popover-open') && !document.hidden;
    if (idle) {
      // Integrate an exponential coast, flowing into the idle speed in the
      // direction of the throw. Frame rate does not set the drag distance.
      const target = spinning ? turn * 0.15 : 0;
      const decay = Math.exp(-3.9 * dt);
      const dx = target * dt + ((vx - target) * (1 - decay)) / 3.9;
      vx = target + (vx - target) * decay;
      if (Math.abs(vx - target) < 0.0008) vx = target;
      let dy = 0;
      const returning = returnAt && now >= returnAt;
      if (returning) {
        // Critically damped pitch return starts at the release velocity.
        const error = pitch - home;
        const c = vy + 8 * error;
        const t = reduced.matches ? 0 : Math.exp(-8 * dt);
        dy = (error + c * dt) * t - error;
        vy = (vy - 8 * c * dt) * t;
        if (zoom <= 1.05) offset.multiplyScalar(t);
        if (
          Math.abs(error + dy) < 0.0003 &&
          Math.abs(vy) < 0.003 &&
          (zoom > 1.05 || offset.length() < 0.015 || t === 0 || now - returnAt > 1100)
        ) {
          dy = -error;
          vy = returnAt = 0;
          if (zoom <= 1.05) offset.set(0, 0, 0);
        }
      } else {
        dy = (vy * (1 - decay)) / 3.9;
        vy *= decay;
        if (Math.abs(vy) < 0.001) vy = 0;
      }
      orbit(dx, dy, returning && zoom > 1.05 ? pivot : undefined);
    }
    limitOffset();
    group.rotation.set(pitch, yaw, 0, 'XYZ');
    group.position.copy(offset);
    key.position.set(-80, 115, 82).add(offset);
    key.target = group;
    shadow.material.opacity = T.MathUtils.smoothstep(pitch, 0, 0.14);
    renderer.render(scene, camera);
    if (idle && (spinning || returnAt || vx || vy)) redraw();
  }
  function updateCamera() {
    const viewHeight = Math.min(height * 0.86, Math.max(height - 182, height * 0.6), width * 1.2);
    scale = (viewHeight / 84) * zoom;
    document.querySelector('.brand').classList.toggle('zoomed', zoom > 1.17);
    camera.left = -(camera.right = width / (2 * scale));
    camera.bottom = -(camera.top = height / (2 * scale));
    camera.updateProjectionMatrix();
    redraw();
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(width, height, false);
    updateCamera();
  }
  function stopThrow() {
    vx = vy = 0;
    last = performance.now();
    redraw();
  }
  function play(value) {
    spinning = value;
    el('spin').setAttribute('aria-pressed', String(value));
    vx = value ? turn * 0.15 : 0;
    vy = 0;
    redraw();
  }
  function reset() {
    pitch = home;
    yaw = 0;
    zoom = 1;
    offset.set(0, 0, 0);
    returnAt = 0;
    updateCamera();
    stopThrow();
  }

  // With an orthographic camera there is no need to move the hit point
  // to the centre of the screen. Offset the rotated object by the change
  // in the hit point's projection, leaving it under the original pointer.
  function hit(x, y) {
    group.rotation.set(pitch, yaw, 0, 'XYZ');
    group.position.copy(offset);
    group.updateMatrixWorld();
    ray.setFromCamera({ x: (x / width) * 2 - 1, y: 1 - (y / height) * 2 }, camera);
    const first = ray.intersectObjects(
      meshes.filter((m) => m.visible),
      false,
    )[0];
    return first ? group.worldToLocal(first.point) : new T.Vector3();
  }
  // Project a sparse sample of the actual surface. When the model fits,
  // keep it in frame. For close-ups keep a real surface point in view
  // even when an orbit exposes the empty space between the figures.
  const sample = [];
  for (const geo of geometries.slice(0, body.length)) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 73) sample.push(new T.Vector3().fromBufferAttribute(pos, i));
  }
  function limitOffset() {
    const halfW = width / (2 * scale),
      halfH = height / (2 * scale);
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    let best = Infinity,
      nearX = 0,
      nearY = 0;
    for (const v of sample) {
      const x = c * v.x + s * v.z,
        y = cp * v.y - sp * (c * v.z - s * v.x);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      const ax = x + offset.x,
        ay = y + offset.y;
      const dist = (ax / halfW) ** 2 + (ay / halfH) ** 2;
      if (dist < best) {
        best = dist;
        nearX = ax;
        nearY = ay;
      }
    }
    if (best > 0.36) {
      const correction = 1 - 0.6 / Math.sqrt(best);
      offset.x -= nearX * correction;
      offset.y -= nearY * correction;
    }
    function bounded(value, min, max, half, reserve = 0) {
      // Use spare space for the controls before permitting additional pan.
      const pad = Math.max(2, Math.min(reserve, half - (max - min) / 2));
      // When zoomed in, swap the limits so the frame stays inside the
      // bounds. They meet at the fit threshold, with no sudden pan jump.
      const a = -half - min + pad,
        b = half - max - pad;
      return T.MathUtils.clamp(value, Math.min(a, b), Math.max(a, b));
    }
    offset.x = bounded(offset.x, minX, maxX, halfW);
    offset.y = bounded(offset.y, minY, maxY, halfH, 74 / scale);
  }
  function orbit(dx, dy, anchor) {
    const old = anchor?.clone().applyEuler(new T.Euler(pitch, yaw, 0));
    yaw += dx;
    pitch = T.MathUtils.clamp(pitch + dy, -Math.PI / 2, Math.PI / 2);
    if (anchor) {
      const next = anchor.clone().applyEuler(new T.Euler(pitch, yaw, 0));
      offset.x += old.x - next.x;
      offset.y += old.y - next.y;
    }
  }
  function zoomAt(factor, x = width / 2, y = height / 2) {
    const old = scale;
    zoom = T.MathUtils.clamp(zoom * factor, 0.48, 7);
    updateCamera();
    offset.x += (x - width / 2) * (1 / scale - 1 / old);
    offset.y -= (y - height / 2) * (1 / scale - 1 / old);
    limitOffset();
  }
  function gesture() {
    const [a, b] = touches.values();
    return b
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
      : a;
  }
  let pivot = new T.Vector3(),
    rotated = false;
  canvas.onpointerdown = (e) => {
    if (e.button > 2 || touches.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      pan: e.button !== 0 || e.ctrlKey || e.shiftKey || e.metaKey,
    });
    returnAt = vx = vy = 0;
    lastDrag = e.timeStamp;
    rotated = false;
    if (touches.size === 1) pivot = el('pivot').checked ? hit(e.clientX, e.clientY) : new T.Vector3();
    redraw();
  };
  canvas.onpointermove = (e) => {
    const point = touches.get(e.pointerId);
    if (!point) return;
    const prev = { ...gesture() };
    point.x = e.clientX;
    point.y = e.clientY;
    const cur = gesture();
    const dx = cur.x - prev.x,
      dy = cur.y - prev.y;
    if (touches.size === 2 || point.pan) {
      offset.x += dx / scale;
      offset.y -= dy / scale;
      if (touches.size === 2) zoomAt(cur.dist / prev.dist, cur.x, cur.y);
      limitOffset();
      redraw();
    } else {
      rotated = true;
      const k = 3.6 / Math.min(width, height);
      const elapsed = Math.max(1 / 120, (e.timeStamp - lastDrag) / 1000);
      lastDrag = e.timeStamp;
      if (!reduced.matches) {
        const weight = 1 - Math.exp(-elapsed * 24);
        vx = T.MathUtils.lerp(vx, T.MathUtils.clamp((dx * k) / elapsed, -5, 5), weight);
        vy = T.MathUtils.lerp(vy, T.MathUtils.clamp((dy * k) / elapsed, -4, 4), weight);
      }
      orbit(dx * k, dy * k, pivot);
      redraw();
    }
  };
  function release(e) {
    if (!touches.delete(e.pointerId)) return;
    if (touches.size) {
      lastDrag = e.timeStamp;
      const p = gesture();
      pivot = el('pivot').checked ? hit(p.x, p.y) : new T.Vector3();
    } else {
      const stale = e.timeStamp - lastDrag;
      if (!rotated || stale > 100 || e.type !== 'pointerup' || reduced.matches) vx = vy = 0;
      if (Math.abs(vx) > 0.12) turn = Math.sign(vx);
      last = performance.now();
      if (rotated && el('upright').checked) returnAt = last;
      redraw();
    }
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1);
      zoomAt(Math.exp(-pixels * (e.ctrlKey ? 0.009 : 0.0016)), e.clientX, e.clientY);
      stopThrow();
    },
    { passive: false },
  );

  canvas.onkeydown = (e) => {
    const action = {
      ArrowLeft: () => orbit(-0.14, 0),
      ArrowRight: () => orbit(0.14, 0),
      ArrowUp: () => orbit(0, -0.14),
      ArrowDown: () => orbit(0, 0.14),
      Home: reset,
      '+': () => zoomAt(1.18),
      '=': () => zoomAt(1.18),
      '-': () => zoomAt(1 / 1.18),
      ' ': () => play(!spinning),
    }[e.key];
    if (typeof action !== 'function') return;
    e.preventDefault();
    returnAt = 0;
    stopThrow();
    action();
  };
  el('reset').onclick = reset;
  el('in').onclick = () => {
    zoomAt(1.24);
    stopThrow();
  };
  el('out').onclick = () => {
    zoomAt(1 / 1.24);
    stopThrow();
  };
  el('spin').onclick = () => play(!spinning);
  el('upright').onchange = (e) => {
    returnAt = e.target.checked ? performance.now() : 0;
    redraw();
  };
  el('layers').onchange = (e) => {
    layers.value = Number(e.target.checked);
    redraw();
  };
  settings.addEventListener('toggle', redraw);
  const full = el('fullscreen');
  if (document.fullscreenEnabled) {
    full.hidden = false;
    full.onclick = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        full.hidden = true;
      }
    };
    document.onfullscreenchange = () =>
      full.setAttribute('aria-pressed', String(!!document.fullscreenElement));
  }
  document.addEventListener('visibilitychange', redraw);
  reduced.onchange = () => play(!reduced.matches);
  new ResizeObserver(resize).observe(canvas);
  resize();
  choose(4);
  play(!reduced.matches);
  el('status').hidden = true;
}
openViewer().catch((error) => {
  console.error(error);
  el('status').textContent = 'No s’ha pogut obrir el model. Prova un navegador amb WebGL 2.';
});
