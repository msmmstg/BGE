import * as THREE from 'three';
import { Events } from './util/events.js';

export function createGame() {
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 400);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  const params = new URLSearchParams(location.search);
  const game = {
    THREE, renderer, scene, camera, canvas,
    events: new Events(),
    dom: { root: document.getElementById('ui-root'), canvas },
    params,
    seed: Number(params.get('seed')) || Math.floor(Math.random() * 2 ** 31),
    state: { running: false, paused: false, inMenu: null, time: 0 },
    systems: [],
  };
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });
  return game;
}
