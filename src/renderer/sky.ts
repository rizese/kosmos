import * as THREE from "three";

export const sunAt = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 30), THREE.MathUtils.degToRad(203));

export const NOISE = `float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// the far sky: a blue gradient, a sun, and high noise clouds lit from the sun's side
export function makeSky(radius: number) {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { time: { value: 0 }, sun: { value: sunAt }, space: { value: 0 }, limb: { value: 0 }, haze: { value: new THREE.Color(0x8cb8f5) } },
    vertexShader: "varying vec3 dir; void main() { dir = (modelMatrix * vec4(position, 1.)).xyz - cameraPosition; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec3 dir; uniform float time; uniform vec3 sun; uniform float space; uniform float limb; uniform vec3 haze; ${NOISE}
      float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(7.1, 3.3); a *= .5; } return v; }
      void main() {
        vec3 d = normalize(dir), s = normalize(sun); float h = max(d.y, 0.);
        vec3 col = mix(vec3(.74, 1., .9), vec3(.16, .74, 1.), smoothstep(0., .22, h));
        col = mix(col, vec3(.06, .52, .98), smoothstep(.2, .95, h));
        float glow = max(dot(d, s), 0.);
        col += vec3(1., .98, .9) * pow(glow, 700.) * 3. + vec3(.7, .92, 1.) * pow(glow, 10.) * .4;
        if (d.y > 0.) {
          vec2 uv = d.xz / (d.y + .1) * 1.3 + vec2(time * .014, time * .005);
          float body = smoothstep(.5, .78, fbm(uv)), shade = smoothstep(.5, .78, fbm(uv - s.xz * .14));
          col = mix(col, mix(vec3(1.), vec3(1., .82, .72), shade * .55), body * smoothstep(.02, .2, d.y) * .8);
        }
        col = mix(col, vec3(.80, 1., .93), smoothstep(.06, 0., d.y));
        // above the air: a lavender-to-violet sky over the planet, whose limb is the circle of directions at the horizon's dip, with a glow of atmosphere hugging it
        float above = d.y - limb, overLimb = smoothstep(-.0012, .0012, above);
        vec3 heaven = mix(vec3(.5, .46, .95), vec3(.3, .25, .72), smoothstep(0., .75, above));
        heaven = mix(heaven, vec3(.66, .9, 1.), exp(-max(above, 0.) * 32.) * .85) + vec3(.8, .95, 1.) * exp(-abs(above) * 500.) * .5 * overLimb;
        col = mix(col, mix(haze, heaven, overLimb), space);
        col += vec3(1., .98, .9) * pow(glow, 700.) * 3. * space;
        gl_FragColor = vec4(col, 1.);
      }` }));
}
