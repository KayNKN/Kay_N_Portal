import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { defaults, makeLCD, wireIndicators } from './lcd.js?v=laser-detail';

let instance;

export function getMonitor() {
  if (!instance) instance = createMonitor().catch(error => { instance = null; throw error; });
  return instance;
}

// The recessed glass is two forward-facing triangles in the Monitor primitive.
// Give just those indices a second material while retaining the authored UV set.
function assignGlass(mesh, lcd) {
  const geometry = mesh.geometry;
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const indices = geometry.index.array;
  const body = [], glass = [];
  const bounds = new THREE.Box3();
  const vertex = new THREE.Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    const tri = Array.from(indices.subarray(i, i + 3));
    const onGlass = tri.every(j => normals.getZ(j) > .999 && Math.abs(positions.getZ(j) + .00243) < .0001);
    (onGlass ? glass : body).push(...tri);
    if (onGlass) tri.forEach(j => bounds.expandByPoint(vertex.fromBufferAttribute(positions, j)));
  }
  if (glass.length !== 6) throw new Error('Unexpected monitor screen topology');
  const size = bounds.getSize(new THREE.Vector3());
  const uv = new Float32Array(positions.count * 2);
  for (const j of glass) {
    uv[j*2] = (positions.getX(j) - bounds.min.x) / size.x;
    uv[j*2+1] = (positions.getY(j) - bounds.min.y) / size.y;
  }
  geometry.setAttribute('glassUv', new THREE.BufferAttribute(uv, 2));
  const glassGeometry = geometry.clone();
  glassGeometry.setIndex(glass);
  glassGeometry.clearGroups();
  const screen = new THREE.Mesh(glassGeometry, lcd);
  screen.layers.set(1);
  mesh.add(screen);
  geometry.setIndex(body);
  geometry.clearGroups();
  return bounds;
}

async function createMonitor() {
  const asset = await new GLTFLoader().loadAsync(new URL('../3D_Model/Games_Monitor.glb?v=authored-emission', import.meta.url).href);
  const renderer = new THREE.WebGLRenderer({
    alpha: true, antialias: true, preserveDrawingBuffer: true,
    powerPreference: 'high-performance'
  });
  const renderCanvas = renderer.domElement;
  renderCanvas.className = 'monitor-screen';
  renderCanvas.setAttribute('aria-hidden', 'true');
  // Cache the cabinet separately. Its expensive canvas copy is needed only
  // on resize or while the physical controls are moving.
  const canvas = document.createElement('canvas');
  const presentation = canvas.getContext('2d', { alpha: true });
  if (!presentation) throw new Error('Monitor presentation unavailable');
  canvas.className = 'monitor-view';
  canvas.setAttribute('aria-hidden', 'true');
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 20);
  const model = asset.scene;
  scene.add(model, new THREE.HemisphereLight(0xfffaf2, 0xa4a7ae, 2.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-2, 3, 4);
  scene.add(key);
  const lcd = makeLCD();
  const u = lcd.uniforms;
  const banks = new Map([1, -1, 0].map(step => [step, {
    levels: new Float32Array(6), targets: new Float32Array(6), until: 0
  }]));
  const caps = [];
  let glassMesh, screenBounds;
  // GLTFLoader associations identify original nodes even when names are sanitized.
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const index = asset.parser.associations.get(mesh)?.nodes;
    const name = asset.parser.json.nodes[index]?.name;
    if (mesh.material.name === 'Monitor') {
      glassMesh = mesh;
      screenBounds = assignGlass(mesh, lcd);
    } else if (['Cube.012', 'Cube.015', 'Cube.017'].includes(name)) {
      mesh.material = mesh.material.clone();
      mesh.material.emissiveIntensity = 0;
      caps.push({ mesh, step: name === 'Cube.012' ? 1 : name === 'Cube.015' ? -1 : 0, rest: mesh.position.clone(), scale: mesh.scale.clone(), color: mesh.material.color.clone(), press: 0, until: 0 });
    } else if (['Cube.013', 'Cube.014', 'Cube.016'].includes(name)) {
      mesh.material = mesh.material.clone();
      if (mesh.material.emissiveMap) {
        wireIndicators(mesh.material, banks.get(name === 'Cube.014' ? 1 : name === 'Cube.013' ? -1 : 0).levels, u);
      }
    }
  });
  if (!glassMesh || caps.length !== 3) throw new Error('Monitor controls or glass missing');
  model.updateMatrixWorld(true);
  const originalGlass = screenBounds.clone().applyMatrix4(glassMesh.matrixWorld).getSize(new THREE.Vector3());
  // Resize the cabinet, glass and controls together so the trailer stays uncropped.
  model.scale.y *= (originalGlass.x / originalGlass.y) / (16 / 9);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  model.position.sub(bounds.getCenter(new THREE.Vector3()));
  model.updateMatrixWorld(true);
  const glassWorld = screenBounds.clone().applyMatrix4(glassMesh.matrixWorld);
  const glassSize = glassWorld.getSize(new THREE.Vector3());
  u.glassAspect.value = glassSize.x / glassSize.y;
  camera.position.z = 4;
  camera.updateMatrixWorld();
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const config = { ...defaults };
  const clickSound = new Audio(new URL('../3D_Model/Display_Audio/BTNs_Click.mp3', import.meta.url).href);
  clickSound.preload = 'auto';
  clickSound.volume = 10 ** (-12 / 20);
  const openDelay = 500;
  let openTimer = null;
  let stage, media, gallery, mediaNode, texture, mediaEvents;
  let width = 0, height = 0, frame = 0, visible = true, lastTime = 0;
  let cabinetDirty = true;
  let lost = false, selectedIndex = 0, heldCap = null;
  let firstFrameAt = -Infinity;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function invalidate() {
    if (!frame && visible && !document.hidden && !lost && canvas.isConnected)
      frame = requestAnimationFrame(draw);
  }
  function configure(values = {}) {
    for (const [key, min, max] of [
      ['pixelDensity', 16, 2048], ['subpixelSpacing', 0, .8], ['brightness', 0, 4],
      ['emissionIntensity', 0, 8], ['bloom', 0, .35], ['maxPixelRatio', 1, 3]
    ]) {
      if (Number.isFinite(values[key])) config[key] = THREE.MathUtils.clamp(values[key], min, max);
    }
    u.columns.value = config.pixelDensity;
    u.gap.value = config.subpixelSpacing;
    u.brightness.value = config.brightness;
    u.emission.value = config.emissionIntensity;
    u.bloom.value = config.bloom;
    const ratio = Math.min(devicePixelRatio || 1, config.maxPixelRatio);
    if (renderer.getPixelRatio() !== ratio) {
      renderer.setPixelRatio(ratio);
      cabinetDirty = true;
    }
    invalidate();
  }
  function resize() {
    if (!stage || !stage.isConnected) return;
    const nextWidth = stage.clientWidth;
    const nextHeight = stage.clientHeight;
    const changed = width !== nextWidth || height !== nextHeight;
    width = nextWidth;
    height = nextHeight;
    if (!width || !height) return;
    if (changed) {
      renderer.setSize(width, height, false);
      cabinetDirty = true;
    }
    const scale = Math.min(width / size.x, height / size.y);
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    for (const [name, px] of Object.entries({
      x: width / 2 + glassWorld.min.x * scale, y: height / 2 - glassWorld.max.y * scale,
      w: (glassWorld.max.x - glassWorld.min.x) * scale, h: (glassWorld.max.y - glassWorld.min.y) * scale
    })) stage.style.setProperty('--glass-' + name, px + 'px');
    // Paint before the browser composites the resized canvas.
    if (visible && !document.hidden && !lost && canvas.isConnected) {
      if (frame) cancelAnimationFrame(frame);
      draw(performance.now());
    }
  }
  const resizeObserver = new ResizeObserver(resize);
  const observer = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) invalidate();
  });
  document.addEventListener('visibilitychange', invalidate);
  function draw(now) {
    frame = 0;
    if (!visible || document.hidden || !canvas.isConnected || lost || !width || !height) return;
    const dt = Math.min(.075, (now - lastTime) / 1000);
    lastTime = now;
    let moving = false;
    const settled = reduced.matches ? 1 : THREE.MathUtils.smoothstep(now - firstFrameAt, 0, 230);
    u.panelResponse.value = THREE.MathUtils.lerp(.38, 1, settled);
    moving ||= settled < 1;
    for (const bank of banks.values()) {
      if (bank.until > 0 && now >= bank.until) {
        bank.targets.fill(0);
        bank.until = 0;
      }
      moving ||= bank.until > 0;
      for (let i = 0; i < bank.levels.length; i++) {
        const target = bank.targets[i];
        const previous = bank.levels[i];
        bank.levels[i] = THREE.MathUtils.damp(bank.levels[i], target, target ? 40 : 12, dt);
        if (Math.abs(target - bank.levels[i]) < .001) bank.levels[i] = target;
        else moving = true;
        cabinetDirty ||= previous !== bank.levels[i];
      }
    }
    for (const cap of caps) {
      const held = !reduced.matches && (cap === heldCap || now < cap.until);
      const previous = cap.press;
      cap.press = THREE.MathUtils.damp(cap.press, held ? 1 : 0, held ? 55 : 20, dt);
      if (!held && cap.press < .001) cap.press = 0;
      cabinetDirty ||= previous !== cap.press;
      cap.mesh.position.z = cap.rest.z - cap.press * .035;
      cap.mesh.position.y = cap.rest.y - cap.press * .018;
      cap.mesh.rotation.x = cap.press * .12;
      cap.mesh.scale.copy(cap.scale).multiplyScalar(1 - .20 * cap.press);
      // The front-facing camera cannot show much depth, so darken the cap
      // as it recedes into its housing to make the press readable.
      cap.mesh.material.color.copy(cap.color).multiplyScalar(1 - .48 * cap.press);
      moving ||= now < cap.until || (held ? cap.press < .999 : cap.press > 0);
    }
    if (cabinetDirty) {
      camera.layers.set(0);
      renderer.render(scene, camera);
      if (canvas.width !== renderCanvas.width || canvas.height !== renderCanvas.height) {
        canvas.width = renderCanvas.width;
        canvas.height = renderCanvas.height;
      }
      presentation.globalCompositeOperation = 'copy';
      presentation.drawImage(renderCanvas, 0, 0);
      cabinetDirty = false;
    }
    camera.layers.set(1);
    renderer.render(scene, camera);
    camera.layers.set(0);
    if (moving) invalidate();
  }
  function hit(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
    ray.setFromCamera(pointer, camera);
    const mesh = ray.intersectObjects(caps.map(cap => cap.mesh), false)[0]?.object;
    return caps.find(cap => cap.mesh === mesh);
  }
  canvas.addEventListener('pointermove', event => {
    canvas.style.cursor = hit(event) ? 'pointer' : '';
  });
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    heldCap = hit(event);
    if (heldCap) invalidate();
  });
  function releaseCap() {
    if (heldCap) { heldCap = null; invalidate(); }
  }
  window.addEventListener('pointerup', releaseCap);
  window.addEventListener('pointercancel', releaseCap);
  window.addEventListener('blur', releaseCap);
  function pulse(step, duration = 370) {
    const bank = banks.get(step);
    for (const [key, other] of banks) {
      if (key !== step) { other.targets.fill(0); other.until = 0; }
    }
    bank.targets.fill(1);
    bank.until = performance.now() + duration;
    invalidate();
  }
  canvas.addEventListener('click', event => {
    const cap = hit(event);
    if (!cap || openTimer !== null) return;
    cap.until = performance.now() + 280;
    if (cap.step === 0) {
      const current = gallery;
      if (!current.__openGame) return;
      pulse(0, openDelay);
      clickSound.currentTime = 0;
      const navigate = () => {
        openTimer = null;
        if (gallery === current && current.isConnected) current.__openGame();
      };
      // Start the click during the user gesture and leave time for playback.
      const timer = openTimer = setTimeout(navigate, openDelay + 250);
      const scheduleNavigation = () => {
        if (openTimer !== timer) return;
        clearTimeout(timer);
        openTimer = setTimeout(navigate, openDelay);
      };
      clickSound.play().then(scheduleNavigation, scheduleNavigation);
    } else if (cap.step > 0) gallery.__next(); else gallery.__prev();
    invalidate();
  });
  function setLED(index, value, step = 1) {
    if (!Number.isInteger(index) || index < 0 || index >= 6 || !Number.isFinite(value)) return;
    const bank = banks.get(step);
    if (!bank) return;
    bank.until = 0;
    bank.targets[index] = THREE.MathUtils.clamp(value, 0, 1);
    invalidate();
  }
  function detachMedia() {
    mediaEvents?.abort();
    texture?.dispose();
    texture = null;
    media = null;
    u.frame.value = null;
    u.hasFrame.value = false;
    u.nativeOverlay.value = false;
    u.preserveFineDetail.value = false;
    firstFrameAt = -Infinity;
  }
  function display(nextStage, node, index, gal, direction) {
    if (openTimer !== null) {
      clearTimeout(openTimer);
      openTimer = null;
      clickSound.pause();
    }
    detachMedia();
    if (stage !== nextStage || !direction) {
      for (const bank of banks.values()) {
        bank.targets.fill(0); bank.levels.fill(0); bank.until = 0;
      }
      cabinetDirty = true;
    }
    if (stage !== nextStage) {
      resizeObserver.disconnect();
      observer.disconnect();
      stage?.classList.remove('monitor-ready');
      stage = nextStage;
      resizeObserver.observe(stage);
      observer.observe(stage);
      visible = true;
    }
    gallery = gal;
    selectedIndex = index;
    if (direction && !lost) {
      pulse(direction);
      clickSound.currentTime = 0;
      void clickSound.play().catch(() => {});
    }
    mediaNode = node;
    if (canvas.parentNode !== stage) stage.prepend(canvas);
    if (renderCanvas.parentNode !== stage) stage.prepend(renderCanvas);
    stage.style.setProperty('--monitor-aspect', size.x / size.y);
    stage.classList.toggle('monitor-ready', !lost);
    node.classList.add('monitor-media');
    if (node.matches('.ytbox,.aud')) node.classList.add('monitor-native');
    media = node.matches('.ytbox,.aud') ? null : node.matches('video,img') ? node : node.querySelector('video,img');
    const video = media instanceof HTMLVideoElement;
    stage.classList.toggle('monitor-video-overlay', video);
    if (video) {
      // Native video playback plus a shader-generated mask rendered only on
      // resize, media changes, or button animation.
      node.classList.add('monitor-native', 'monitor-native-video');
      u.nativeOverlay.value = true;
      const zoom = Number(media.dataset.monitorZoom) || 1;
      media.style.setProperty('--monitor-zoom', zoom);
      media.style.setProperty('--monitor-clip', `${(1 - 1 / zoom) * 50}%`);
      media.classList.toggle('monitor-fill-video', zoom > 1);
      media = null;
    }
    if (media) {
      u.preserveFineDetail.value = media.dataset.preserveFineDetail === "true";
      texture = new THREE.Texture(media);
      texture.generateMipmaps = true;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      // Sample raw sRGB and decode once in the custom fragment shader.
      texture.colorSpace = THREE.NoColorSpace;
      u.frame.value = texture;
      mediaEvents = new AbortController();
      const options = { signal: mediaEvents.signal };
      const ready = () => {
        const w = media.naturalWidth;
        const h = media.naturalHeight;
        if (!w || !h) return;
        const ratio = (w / h) / u.glassAspect.value;
        const zoom = Number(media.dataset.monitorZoom) || 1;
        u.fit.value.set(Math.max(1, ratio) * zoom, Math.max(1, 1 / ratio) * zoom);
        texture.needsUpdate = true;
        if (!u.hasFrame.value) firstFrameAt = performance.now();
        u.hasFrame.value = true;
        invalidate();
      };
      media.addEventListener('load', ready, options);
      ready();
    }
    resize();
  }
  renderCanvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    stage?.classList.remove('monitor-ready');
    stage?.closest('#wb-media')?.classList.add('monitor-fallback');
  });
  renderCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    cabinetDirty = true;
    stage?.closest('#wb-media')?.classList.remove('monitor-fallback');
    if (stage?.isConnected) display(stage, mediaNode, selectedIndex, gallery);
  });
  configure();
  function suspend() {
    visible = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    releaseCap();
    if (openTimer !== null) { clearTimeout(openTimer); openTimer = null; }
  }
  function resume() {
    visible = true;
    resize();
    invalidate();
  }
  return { display, configure, setLED, suspend, resume };
}
