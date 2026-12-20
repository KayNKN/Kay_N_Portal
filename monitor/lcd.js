import * as THREE from 'three';

// Columns across the glass; spacing is the unlit fraction of each RGB strip.
// Edit these defaults, or use monitor.configure({...}) on the live instance.
export const defaults = Object.freeze({
  pixelDensity: 216, subpixelSpacing: 0.16, brightness: 1.04,
  emissionIntensity: 1.0, bloom: 0.06, maxPixelRatio: 1.75
});

export function makeLCD() {
  const uniforms = THREE.UniformsUtils.clone({
    frame: { value: null }, hasFrame: { value: false }, nativeOverlay: { value: false },
    panelResponse: { value: 1 }, preserveFineDetail: { value: false },
    fit: { value: new THREE.Vector2(1, 1) },
    glassAspect: { value: 1 }, columns: { value: defaults.pixelDensity },
    gap: { value: defaults.subpixelSpacing }, brightness: { value: defaults.brightness },
    emission: { value: defaults.emissionIntensity }, bloom: { value: defaults.bloom }
  });
  return new THREE.ShaderMaterial({
    uniforms, toneMapped: false,
    vertexShader: `
      attribute vec2 glassUv;
      varying vec2 glass;
      void main() {
        glass = glassUv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D frame;
      uniform bool hasFrame;
      uniform bool nativeOverlay;
      uniform bool preserveFineDetail;
      uniform vec2 fit;
      uniform float panelResponse;
      uniform float glassAspect, columns, gap, brightness, emission, bloom;
      varying vec2 glass;
      vec3 source(vec2 st) {
        vec2 uv = (st - .5) / fit + .5;
        if (!hasFrame || any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) return vec3(0.);
        vec3 c = texture2D(frame, uv).rgb;
        return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(vec3(.04045), c));
      }
      // Thin emissive red lines can disappear when the image is minified.
      float redDetail(vec2 uv) {
        vec3 c = texture2D(frame, uv, -1.5).rgb;
        float red = max(0., c.r - max(c.g, c.b));
        return pow(red, 2.2) * smoothstep(.12, .55, red);
      }
      // Integral of a periodic pulse. Integrate each colour stripe over the
      // fragment footprint so small/mobile displays converge to the mean.
      float integral(float t, float width) {
        return floor(t) * width + min(fract(t), width);
      }
      float aperture(float start, float width, float footprint) {
        return (integral(start + .5 * footprint, width) -
                integral(start - .5 * footprint, width)) / footprint;
      }
      vec3 highlight(vec2 uv) {
        vec3 c = source(uv);
        float peak = max(c.r, max(c.g, c.b));
        return c * smoothstep(.12, .85, peak);
      }
      void main() {
        vec2 grid = vec2(columns, columns / glassAspect);
        vec2 cell = glass * grid;
        vec2 footprint = max(fwidth(cell), vec2(.0001));
        float resolved = 1. - smoothstep(.55, 1., footprint.x);
        vec3 color = source(glass);
        // Each physical cell displays a shared sample. Retain fine detail when
        // the cell approaches the size of a single display fragment.
        vec2 pixelCenter = (floor(cell) + .5) / grid;
        color = mix(color, source(pixelCenter), .28 * resolved * (preserveFineDetail ? 0. : 1.));
        float fineRed = 0.;
        if (preserveFineDetail && hasFrame) {
          vec2 uv = (glass - .5) / fit + .5;
          float offset = .4 * fwidth(uv.x);
          fineRed = max(redDetail(uv), max(redDetail(uv + vec2(offset, 0.)),
                                        redDetail(uv - vec2(offset, 0.))));
        }
        float width = (1. - gap) / 3.;
        float x = cell.x - gap / 6.;
        vec3 rgb = vec3(aperture(x, width, footprint.x),
                        aperture(x - 1. / 3., width, footprint.x),
                        aperture(x - 2. / 3., width, footprint.x)) / width;
        float rowWidth = .88;
        float cellWidth = 1. - gap;
        float rows = aperture(cell.y - .5 * (1. - rowWidth), rowWidth, footprint.y) / rowWidth;
        float grille = aperture(cell.x - .5 * gap, cellWidth, footprint.x) / cellWidth;
        if (nativeOverlay) {
          // The browser multiplies this procedural RGB mask into the native
          // video layer. The mask never needs to sample or upload video frames.
          vec3 mask = mix(vec3(grille), rgb, .22) * rows;
          gl_FragColor = vec4(mix(vec3(1.), clamp(mask, 0., 1.), .34 * resolved), 1.);
          return;
        }
        float peak = max(color.r, max(color.g, color.b));
        // Reveal the matrix even in subdued footage, with stronger contrast
        // in luminous areas and restrained RGB separation on neutral colours.
        float strength = mix(.14, .46, smoothstep(.02, .65, sqrt(peak))) * resolved;
        color *= mix(vec3(1.), mix(vec3(grille), rgb, .22) * rows, strength);
        if (preserveFineDetail) color.r = max(color.r, .90 * fineRed);
        vec2 spread = .35 / grid;
        vec3 glow = .25 * (highlight(glass + vec2(spread.x, 0.)) +
                           highlight(glass - vec2(spread.x, 0.)) +
                           highlight(glass + vec2(0., spread.y)) +
                           highlight(glass - vec2(0., spread.y)));
        vec2 edge = min(glass, 1. - glass);
        float edgeShade = mix(.67, 1., smoothstep(0., .042, min(edge.x, edge.y)));
        // Keep bright whites textured and let nearby highlights light up dark pixels.
        vec3 signal = max(vec3(0.), color - .0013) + bloom * glow;
        signal /= 1. + .16 * max(signal.r, max(signal.g, signal.b));
        gl_FragColor = vec4(vec3(.00045) + edgeShade * brightness * emission * panelResponse * signal, 1.);
        #include <colorspace_fragment>
      }`
  });
}

// The switch housings reference six indicators in their authored emission maps.
// glTF loads this atlas with flipY=false, so its first row has the smallest V.
export function wireIndicators(material, levels, settings) {
  material.onBeforeCompile = shader => {
    shader.uniforms.indicators = { value: levels };
    shader.uniforms.lampEmission = settings.emission;
    shader.fragmentShader = 'uniform float indicators[6], lampEmission;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      vec2 p = vEmissiveMapUv;
      int lamp = int(clamp(floor((p.y - .282) / .0832), 0., 5.));
      float level = indicators[lamp] * lampEmission;
      totalEmissiveRadiance *= level;
    `);
  };
}
