import * as THREE from 'three';

// Light + fog are evaluated per vertex (cheap on software rasterisers); the fragment stage only samples the atlas.
const VERT = `
attribute vec4 aColor;
attribute vec4 aLight;
uniform float uSky;
uniform vec3 uSkyTint;
uniform float uFogNear;
uniform float uFogFar;
varying vec2 vUv;
varying vec4 vCol;
varying float vFog;
void main() {
  vUv = uv;
  float skyB = exp2(-0.3219 * (15.0 - aLight.x * 15.0)) * uSky;
  float blkB = aLight.y > 0.0 ? exp2(-0.3219 * (15.0 - aLight.y * 15.0)) : 0.0;
  vec3 l = max(vec3(skyB) * uSkyTint, vec3(blkB) * vec3(1.0, 0.84, 0.64));
  l = max(l, vec3(0.018, 0.02, 0.03));
  vCol = vec4(aColor.rgb * l, aColor.a);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFog = smoothstep(uFogNear, uFogFar, length(mv.xyz));
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform sampler2D map;
uniform vec3 uFogColor;
uniform float uAlphaTest;
varying vec2 vUv;
varying vec4 vCol;
varying float vFog;
void main() {
  vec4 t = texture2D(map, vUv);
  if (t.a < uAlphaTest) discard;
  vec3 c = mix(t.rgb * vCol.rgb, uFogColor, vFog);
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
