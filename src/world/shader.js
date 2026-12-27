import * as THREE from 'three';

const VERT = `
attribute vec4 aColor;
attribute vec4 aLight;
varying vec2 vUv;
varying vec4 vCol;
varying vec2 vLit;
varying float vDist;
void main() {
  vUv = uv; vCol = aColor; vLit = aLight.xy;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform sampler2D map;
uniform float uSky;
uniform vec3 uSkyTint;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uAlphaTest;
varying vec2 vUv;
varying vec4 vCol;
varying vec2 vLit;
varying float vDist;
void main() {
  vec4 t = texture2D(map, vUv);
  if (t.a < uAlphaTest) discard;
  float skyB = pow(0.8, 15.0 - vLit.x * 15.0) * uSky;
  float blkB = vLit.y > 0.0 ? pow(0.8, 15.0 - vLit.y * 15.0) : 0.0;
  vec3 l = max(vec3(skyB) * uSkyTint, vec3(blkB) * vec3(1.0, 0.84, 0.64));
  l = max(l, vec3(0.018, 0.02, 0.03));
  vec3 c = t.rgb * vCol.rgb * l;
  float f = smoothstep(uFogNear, uFogFar, vDist);
  c = mix(c, uFogColor, f);
  gl_FragColor = vec4(c, t.a * vCol.a);
  #include <colorspace_fragment>
}`;

export function createWorldMaterials(atlas) {
  const U = {
    map: { value: atlas },
    uSky: { value: 1 },
    uSkyTint: { value: new THREE.Color(1, 1, 1) },
    uFogColor: { value: new THREE.Color(0.6, 0.75, 1) },
    uFogNear: { value: 60 },
    uFogFar: { value: 100 },
  };
  const opaque = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...U, uAlphaTest: { value: 0.5 } } });
  const trans = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...U, uAlphaTest: { value: 0.02 } },
    transparent: true, depthWrite: false,
  });
  return { U, opaque, trans };
}
