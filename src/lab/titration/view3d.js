// 3D (Three.js) view of the titration bench. Same interface as view2d.js.
// Loaded on demand so the 2D mode stays light.
import * as THREE from 'three';
import { Lab3D } from '../../core/lab3d.js';
import { createBuret, createErlenmeyer, createStand, createBottle, createWashBottle, createBeaker, liquidMaterial } from '../../core/apparatus.js';
import { buretLevelY } from '../flaskProfile.js';

const BURET_Y = 15.5;   // world y of the buret tip
const FLASK_Y = 1.6;    // flask base sits on the white tile
const VALVE = { closed: 0, drop: 0.4, slow: 0.8, fast: Math.PI / 2 };
const G = 900;          // cm/s², slightly slowed so drops are visible
const HOME_POS = [12, 52, 128], HOME_TARGET = [10, 38, 0];

export function createView3D(container, handlers) {
  const lab = new Lab3D(container);
  const { scene, renderer } = lab;
  lab.camera.position.set(...HOME_POS);
  lab.controls.target.set(...HOME_TARGET);
  lab.controls.update();

  const stand = createStand();
  scene.add(stand.group);
  const buret = createBuret(renderer);
  buret.group.position.y = BURET_Y;
  scene.add(buret.group);
  const flask = createErlenmeyer();
  flask.group.position.y = FLASK_Y;
  scene.add(flask.group);

  const titrantBottle = createBottle({ radius: 3.4, height: 14, renderer });
  titrantBottle.group.position.set(26, 0, -6);
  const sampleBottle = createBottle({ radius: 2.8, height: 11, renderer });
  sampleBottle.group.position.set(38, 0, 4);
  const indBottle = createBottle({ radius: 1.6, height: 5.5, amber: true, dropper: true, renderer });
  indBottle.group.position.set(17, 0, 9);
  const wash = createWashBottle();
  wash.group.position.set(-22, 0, 4);
  const beaker = createBeaker();
  beaker.group.position.set(-32, 0, -6);
  scene.add(titrantBottle.group, sampleBottle.group, indBottle.group, wash.group, beaker.group);

  lab.addClickable(titrantBottle.group, 'Botol titran: klik untuk mengisi buret', handlers.fill);
  lab.addClickable(sampleBottle.group, 'Botol sampel: klik untuk memipet sampel', handlers.sample);
  lab.addClickable(indBottle.group, 'Indikator: klik untuk meneteskan 3 tetes', handlers.indicator);
  lab.addClickable(buret.handle, 'Keran buret: klik untuk membuka/menutup', handlers.valve);
  lab.addClickable(flask.group, 'Erlenmeyer: klik untuk menggoyang', handlers.swirl);

  const dropGeo = new THREE.SphereGeometry(0.17, 12, 10);
  const dropMat = liquidMaterial(0xdceefa, 0.6);
  const streamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 10).translate(0, -0.5, 0), dropMat);
  streamMesh.position.y = BURET_Y;
  streamMesh.visible = false;
  scene.add(streamMesh);

  const drops = [];
  const st = { reading: null, valve: 'closed', swirl: false, swirlT: 0, swirlAmp: 0, stream: false, focus: 'all' };
  const surfaceWorld = () => FLASK_Y + flask.surfaceY();

  const api = {
    kind: '3d',
    setTitrant({ rgb, opacity }) {
      buret.setLiquid(rgb, opacity);
      dropMat.color.setRGB(...rgb, THREE.SRGBColorSpace);
      dropMat.opacity = Math.max(0.5, opacity);
    },
    setLabels({ titrant, sample, indicator, titrantColor, indicatorColor }) {
      titrantBottle.setLabel(titrant);
      titrantBottle.setLiquid(titrantColor || [0.9, 0.95, 1], titrantColor && Math.min(...titrantColor) < 0.5 ? 0.9 : 0.4);
      sampleBottle.setLabel(sample);
      indBottle.group.visible = !!indicator;
      if (indicator) {
        indBottle.setLabel([indicator]);
        indBottle.setLiquid(indicatorColor || [0.75, 0.2, 0.2], 0.7);
      }
    },
    setBuret(reading) { st.reading = reading; buret.setReading(reading); },
    setValve(mode) { st.valve = mode; },
    setFlask(volume, look) { flask.setVolume(volume); flask.setLiquid(look.rgb, look.opacity); },
    setStream(on) { st.stream = on; },
    setSwirl(on) { st.swirl = on; },
    emitDrop(onLand) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.scale.y = 1.3;
      m.position.set(0, BURET_Y - 0.2, 0);
      m.renderOrder = 1;
      scene.add(m);
      drops.push({ m, v: 0, onLand });
    },
    focus(target) {
      st.focus = target;
      if (target === 'buret' && st.reading != null) {
        const y = BURET_Y + buretLevelY(Math.min(50, st.reading));
        lab.flyTo([0, y, 13], [0, y, 0]); // eye level with the meniscus: no parallax error
      } else if (target === 'flask') lab.flyTo([0, 17, 30], [0, 5, 0]);
      else lab.flyTo(HOME_POS, HOME_TARGET);
    },
    frame(dt) {
      const cur = buret.valveAngle();
      buret.setValve(cur + (VALVE[st.valve] - cur) * Math.min(1, dt * 12));
      const sy = surfaceWorld();
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.v += G * dt;
        d.m.position.y -= d.v * dt;
        if (d.m.position.y <= sy) {
          scene.remove(d.m);
          drops.splice(i, 1);
          d.onLand();
        }
      }
      streamMesh.visible = st.stream;
      if (st.stream) streamMesh.scale.y = Math.max(0.01, BURET_Y - sy);
      st.swirlAmp += ((st.swirl ? 0.05 : 0) - st.swirlAmp) * Math.min(1, dt * 6);
      st.swirlT += dt * 10;
      flask.group.rotation.x = st.swirlAmp * Math.sin(st.swirlT);
      flask.group.rotation.z = st.swirlAmp * Math.cos(st.swirlT);
      lab.frame(dt);
    },
    flushDrops() {
      for (const d of drops.splice(0)) { scene.remove(d.m); d.onLand(); }
    },
    dispose() { lab.dispose(); },
  };
  return api;
}
