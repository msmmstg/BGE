import * as THREE from 'three';
import { DAY_LENGTH } from './constants.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

const NAMED_TIMES = { sunrise: 0.0, dawn: 0.0, morning: 0.06, day: 0.15, noon: 0.25, afternoon: 0.35, sunset: 0.5, dusk: 0.5, evening: 0.53, night: 0.65, midnight: 0.75 };

const C_DAY = new THREE.Color(0x78a7ff), C_NIGHT = new THREE.Color(0x03060f), C_SUNSET = new THREE.Color(0xf08a4b);
const GRAY = new THREE.Color();
const SUN_DAY = new THREE.Color(0xfff2d8), SUN_NIGHT = new THREE.Color(0x8aa0ff);
const T_DAY = new THREE.Color(1, 1, 1), T_NIGHT = new THREE.Color(0.5, 0.62, 1.0), T_SUNSET = new THREE.Color(1.0, 0.8, 0.66);

export class Environment {
  constructor(game) {
    this.game = game;
    this.dayLength = DAY_LENGTH;
    this.timeOfDay = 0.06;
    const tp = game.params?.get('time');
    if (tp != null && tp !== '') {
      if (NAMED_TIMES[tp] != null) this.timeOfDay = NAMED_TIMES[tp];
      else if (!Number.isNaN(Number(tp))) this.timeOfDay = ((Number(tp) % 1) + 1) % 1;
    }
    this.frozen = game.params?.has('freeze') || false;
    this.daylight = 1;
    this.skyBrightness = 1;
    this.skyColor = new THREE.Color();
    this.fogColor = new THREE.Color();
    this.skyTint = new THREE.Color(1, 1, 1);
    this.sunDirection = new THREE.Vector3(0, 1, 0);
    this.fogNear = 60; this.fogFar = 100;
    this.underwater = false; this.inLava = false;
    this.rain = 0;
    this._cloudPhase = 0;

    const scene = game.scene;
    scene.background = this.skyColor;
    scene.fog = new THREE.Fog(this.fogColor, 60, 100);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.6);
    this.sunLight = new THREE.DirectionalLight(0xfff2d8, 0.8);
    scene.add(this.ambient, this.sunLight, this.sunLight.target);

    this.sky = new THREE.Group();
    this.sky.name = 'sky';
    scene.add(this.sky);
    this._build();
    this._buildRain();
    this._apply();
  }

  _canvasTex(name, fallbackColor) {
    const tx = this.game.textures;
    let t = null;
    try { t = tx?.skyTexture?.(name) || null; } catch { t = null; }
    if (!t) {
      const c = document.createElement('canvas'); c.width = c.height = 16;
      const g = c.getContext('2d'); g.fillStyle = fallbackColor; g.fillRect(0, 0, 16, 16);
      t = new THREE.CanvasTexture(c);
      t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    }
    return t;
  }

  _build() {
    const mk = (name, color, size) => {
      const mat = new THREE.MeshBasicMaterial({ map: this._canvasTex(name, color), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      m.frustumCulled = false; m.renderOrder = -2;
      this.sky.add(m);
      return m;
    };
    this.sun = mk('sun', '#fff6b0', 70);
    this.moon = mk('moon', '#dfe6ff', 50);
    // stars
    const n = 900, pos = new Float32Array(n * 3);
    let s = 1234567;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(th) * r * 360; pos[i * 3 + 1] = u * 360; pos[i * 3 + 2] = Math.sin(th) * r * 360;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(g, this.starMat);
    this.stars.frustumCulled = false; this.stars.renderOrder = -3;
    this.sky.add(this.stars);
    // clouds
    const ct = this._canvasTex('cloud', '#ffffff');
    ct.wrapS = ct.wrapT = THREE.RepeatWrapping;
    this.cloudTex = ct;
    this.cloudMat = new THREE.MeshBasicMaterial({ map: ct, transparent: true, opacity: 0.85, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), this.cloudMat);
    this.clouds.rotation.x = -Math.PI / 2;
    this.clouds.frustumCulled = false; this.clouds.renderOrder = -1;
    this.sky.add(this.clouds);
    this.cloudScale = 12; // blocks per cloud texel
    ct.repeat.set(900 / (this.cloudScale * 64), 900 / (this.cloudScale * 32));
  }

  setTime(t) { this.timeOfDay = ((t % 1) + 1) % 1; this._apply(); }
  isNight() { return this.daylight < 0.3; }
  getSkyColor() { return this.skyColor; }

  setUnderwater(flag, lava = false) { this.underwater = !!flag; this.inLava = !!lava && !!flag; }

  setRain(v) { this._rainTarget = clamp01(v); this._weatherTimer = 240; }
  get raining() { return this.rain > 0.3; }
  get rainLevel() { return this.rain; }

  _buildRain() {
    const n = 1400;
    this._rainOff = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { this._rainOff[i * 3] = Math.random() * 40 - 20; this._rainOff[i * 3 + 1] = Math.random() * 30; this._rainOff[i * 3 + 2] = Math.random() * 40 - 20; }
    const g = new THREE.BufferGeometry();
    this._rainPos = new Float32Array(n * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this._rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xa8bce8, transparent: true, opacity: 0.45, fog: false, depthWrite: false });
    this.rainLines = new THREE.LineSegments(g, this.rainMat);
    this.rainLines.frustumCulled = false; this.rainLines.visible = false;
    this.sky.add(this.rainLines);
  }

  _updateWeather(dt) {
    if (this._rainTarget === undefined) { this._rainTarget = this.game.params?.has('rain') ? 1 : 0; this._weatherTimer = 150 + Math.random() * 300; this._rainFall = 0; if (this._rainTarget) { this.rain = 1; this._weatherTimer = 1e9; } }
    this._weatherTimer -= dt;
    if (this._weatherTimer <= 0) {
      this._rainTarget = this._rainTarget > 0 ? 0 : 1;
      this._weatherTimer = this._rainTarget ? 60 + Math.random() * 120 : 200 + Math.random() * 400;
    }
    this.rain += (this._rainTarget - this.rain) * Math.min(1, dt * 0.25);
    if (Math.abs(this._rainTarget - this.rain) < 0.01) this.rain = this._rainTarget;
    const w = this.game.world, p = this.game.camera.position;
    let dry = false;
    if (w && this.rain > 0.02) { const b = w.getBiomeAt?.(p.x, p.z); dry = b === 'desert' || b === 'badlands' || b === 'savanna'; }
    const show = this.rain > 0.05 && !dry && !this.underwater;
    this.rainLines.visible = show;
    if (!show) return;
    this.rainMat.opacity = 0.15 + 0.35 * this.rain;
    this._rainFall = (this._rainFall + dt * 22) % 30;
    const n = this._rainOff.length / 3, pos = this._rainPos, off = this._rainOff;
    for (let i = 0; i < n; i++) {
      const y = ((off[i * 3 + 1] - this._rainFall) % 30 + 30) % 30 - 12;
      pos[i * 6] = p.x + off[i * 3]; pos[i * 6 + 1] = p.y + y; pos[i * 6 + 2] = p.z + off[i * 3 + 2];
      pos[i * 6 + 3] = pos[i * 6] - 0.05; pos[i * 6 + 4] = pos[i * 6 + 1] - 0.7; pos[i * 6 + 5] = pos[i * 6 + 2];
    }
    this.rainLines.geometry.attributes.position.needsUpdate = true;
  }

  update(dt) {
    if (!this.frozen) this.timeOfDay = (this.timeOfDay + dt / this.dayLength) % 1;
    this._cloudPhase += dt * 0.35;
    this._updateWeather(dt);
    this._apply();
  }

  _apply() {
    const a = this.timeOfDay * Math.PI * 2;
    const sinA = Math.sin(a), cosA = Math.cos(a);
    const day = smooth((sinA + 0.12) / 0.45);
    this.daylight = day;
    const wet = 1 - 0.3 * this.rain;
    this.skyBrightness = (0.12 + 0.88 * day) * wet;
    const sunset = Math.exp(-Math.pow(sinA / 0.22, 2)) * 0.85;
    // sky
    this.skyColor.copy(C_NIGHT).lerp(C_DAY, day).lerp(C_SUNSET, sunset * 0.65);
    this.skyTint.copy(T_NIGHT).lerp(T_DAY, day).lerp(T_SUNSET, sunset * 0.7);
    if (this.rain > 0) { const gr = (this.skyColor.r + this.skyColor.g + this.skyColor.b) / 3 * 0.8; this.skyColor.lerp(GRAY.setRGB(gr, gr, gr * 1.05), this.rain * 0.6); }
    this.fogColor.copy(this.skyColor);
    const rd = this.game.world?.renderDistance ?? 6;
    let far = Math.max(48, rd * 16 * 0.95), near = far * 0.55;
    if (this.underwater) {
      if (this.inLava) { this.fogColor.set(0xd04a10); near = 0.1; far = 3.5; this.skyColor.copy(this.fogColor); }
      else { this.fogColor.setRGB(0.05, 0.2, 0.42).multiplyScalar(0.25 + 0.75 * day); near = 0.1; far = 24; this.skyColor.copy(this.fogColor); }
    }
    this.fogNear = near; this.fogFar = far;
    const scene = this.game.scene;
    if (scene.fog) { scene.fog.color.copy(this.fogColor); scene.fog.near = near; scene.fog.far = far; }
    // sun / moon placement relative to camera
    const cam = this.game.camera;
    const cp = cam.position;
    this.sunDirection.set(cosA, sinA, 0.28).normalize();
    this.sun.position.copy(cp).addScaledVector(this.sunDirection, 330);
    this.sun.lookAt(cp);
    this.moon.position.copy(cp).addScaledVector(this.sunDirection, -330);
    this.moon.lookAt(cp);
    this.sun.visible = sinA > -0.3 && !this.underwater;
    this.moon.visible = sinA < 0.3 && !this.underwater;
    this.stars.position.copy(cp);
    this.stars.rotation.z = a;
    this.starMat.opacity = this.underwater ? 0 : clamp01(1 - day * 1.6) * 0.95;
    // clouds
    this.clouds.visible = !this.underwater;
    this.clouds.position.set(cp.x, 118, cp.z);
    this.cloudTex.offset.set(cp.x / (this.cloudScale * 64) + this._cloudPhase / (this.cloudScale * 64) * 2, -cp.z / (this.cloudScale * 32));
    const cb = 0.03 + 0.97 * day;
    this.cloudMat.color.setRGB(lerp(cb, 1, sunset * 0.3), lerp(cb, 0.85, sunset * 0.3) * 1, lerp(cb, 0.8, sunset * 0.3) * 1);
    // lights for non-voxel objects (mobs, items)
    this.ambient.intensity = 0.28 + 0.62 * day;
    this.sunLight.intensity = 0.15 + 0.7 * day;
    this.sunLight.position.copy(cp).addScaledVector(this.sunDirection, 80);
    this.sunLight.target.position.copy(cp);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.color.copy(SUN_DAY).lerp(SUN_NIGHT, 1 - day);
  }
}
