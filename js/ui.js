/**
 * ui.js
 * --------------------------------------------------------------------------
 * Construit le panneau de paramètres à partir d'un SCHÉMA déclaratif et
 * gère la lecture/écriture des valeurs. Ajouter un paramètre = ajouter une
 * ligne au schéma (pas de HTML à écrire à la main).
 * --------------------------------------------------------------------------
 */
'use strict';

const WORLD = { w: 1600, h: 1000 };

/** Paramètres par défaut, regroupés par section. */
function defaultParams() {
  return {
    sim: { dt: 0.02, maxTime: 60, bounds: { ...WORLD } },
    target: {
      x: 1300, y: 250, heading: Math.PI * 0.75, speed: 120,
      maneuverFreq: 0.5, maneuverAmp: 1.2, randomness: 0.5, maxTurnRate: 1.5,
    },
    interceptor: {
      x: 150, y: 800, heading: -Math.PI * 0.25, speed: 180,
      law: 'pn', N: 4, maxLatAccel: 400, minTurnRadius: 40,
      maxTurnRate: 3, hitRadius: 20,
    },
  };
}

/**
 * Schéma des contrôles. Chaque entrée :
 *   { path, label, min, max, step, unit }  -> slider + champ numérique
 *   { path, label, type:'select', options } -> menu déroulant
 */
const SCHEMA = [
  {
    title: 'Simulation', items: [
      { path: 'sim.dt', label: 'Pas de temps', min: 0.005, max: 0.05, step: 0.005, unit: 's' },
      { path: 'sim.maxTime', label: 'Temps max', min: 5, max: 180, step: 5, unit: 's' },
    ],
  },
  {
    title: 'Drone cible (bleu)', items: [
      { path: 'target.speed', label: 'Vitesse', min: 20, max: 300, step: 5, unit: 'u/s' },
      { path: 'target.x', label: 'Position X', min: 0, max: WORLD.w, step: 10, unit: '' },
      { path: 'target.y', label: 'Position Y', min: 0, max: WORLD.h, step: 10, unit: '' },
      { path: 'target.heading', label: 'Cap initial', min: -Math.PI, max: Math.PI, step: 0.05, unit: 'rad' },
      { path: 'target.maneuverFreq', label: 'Fréq. changements', min: 0, max: 2, step: 0.05, unit: 'Hz' },
      { path: 'target.maneuverAmp', label: 'Ampl. changements', min: 0, max: Math.PI, step: 0.05, unit: 'rad' },
      { path: 'target.randomness', label: 'Aléa', min: 0, max: 1, step: 0.05, unit: '' },
      { path: 'target.maxTurnRate', label: 'Rotation max', min: 0.2, max: 5, step: 0.1, unit: 'rad/s' },
    ],
  },
  {
    title: 'Drone intercepteur (rouge)', items: [
      { path: 'interceptor.law', label: 'Loi de guidage', type: 'select', options: [
        { value: 'pn', label: 'Navigation Proportionnelle' },
        { value: 'pursuit', label: 'Poursuite pure' },
      ] },
      { path: 'interceptor.N', label: 'Constante N', min: 1, max: 8, step: 0.1, unit: '' },
      { path: 'interceptor.speed', label: 'Vitesse', min: 20, max: 400, step: 5, unit: 'u/s' },
      { path: 'interceptor.x', label: 'Position X', min: 0, max: WORLD.w, step: 10, unit: '' },
      { path: 'interceptor.y', label: 'Position Y', min: 0, max: WORLD.h, step: 10, unit: '' },
      { path: 'interceptor.heading', label: 'Cap initial', min: -Math.PI, max: Math.PI, step: 0.05, unit: 'rad' },
      { path: 'interceptor.maxLatAccel', label: 'Accél. latérale max', min: 50, max: 1500, step: 10, unit: 'u/s²' },
      { path: 'interceptor.minTurnRadius', label: 'Rayon virage min', min: 0, max: 300, step: 5, unit: 'u' },
      { path: 'interceptor.maxTurnRate', label: 'Rotation max', min: 0.5, max: 8, step: 0.1, unit: 'rad/s' },
      { path: 'interceptor.hitRadius', label: 'Tolérance interception', min: 5, max: 80, step: 1, unit: 'u' },
    ],
  },
];

/** Lit/écrit une valeur via un chemin "a.b.c". */
function getPath(obj, path) {
  return path.split('.').reduce((o, k) => o[k], obj);
}
function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((o, k) => o[k], obj)[last] = value;
}

class ControlPanel {
  /**
   * @param {HTMLElement} container
   * @param {object} params  objet de paramètres (modifié en place)
   * @param {function} onChange  callback(path, value)
   */
  constructor(container, params, onChange) {
    this.params = params;
    this.onChange = onChange;
    this.inputs = {}; // path -> {slider, number} pour resynchroniser
    this.build(container);
  }

  build(container) {
    container.innerHTML = '';
    for (const section of SCHEMA) {
      const sec = document.createElement('div');
      sec.className = 'section';
      const h = document.createElement('h3');
      h.textContent = section.title;
      sec.appendChild(h);
      for (const item of section.items) {
        sec.appendChild(item.type === 'select'
          ? this.buildSelect(item)
          : this.buildSlider(item));
      }
      container.appendChild(sec);
    }
  }

  buildSlider(item) {
    const row = document.createElement('div');
    row.className = 'control';

    const label = document.createElement('label');
    label.textContent = item.label;

    const value = getPath(this.params, item.path);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = item.min; slider.max = item.max; slider.step = item.step;
    slider.value = value;

    const number = document.createElement('input');
    number.type = 'number';
    number.className = 'num';
    number.min = item.min; number.max = item.max; number.step = item.step;
    number.value = +value.toFixed(4);

    const unit = document.createElement('span');
    unit.className = 'unit';
    unit.textContent = item.unit || '';

    const apply = (v) => {
      const num = clamp(parseFloat(v), item.min, item.max);
      slider.value = num;
      number.value = +num.toFixed(4);
      setPath(this.params, item.path, num);
      this.onChange(item.path, num);
    };
    slider.addEventListener('input', (e) => apply(e.target.value));
    number.addEventListener('input', (e) => apply(e.target.value));

    const top = document.createElement('div');
    top.className = 'control-top';
    top.appendChild(label);
    const right = document.createElement('div');
    right.className = 'control-val';
    right.appendChild(number);
    right.appendChild(unit);
    top.appendChild(right);

    row.appendChild(top);
    row.appendChild(slider);

    this.inputs[item.path] = { slider, number };
    return row;
  }

  buildSelect(item) {
    const row = document.createElement('div');
    row.className = 'control';
    const label = document.createElement('label');
    label.textContent = item.label;

    const select = document.createElement('select');
    for (const opt of item.options) {
      const o = document.createElement('option');
      o.value = opt.value; o.textContent = opt.label;
      select.appendChild(o);
    }
    select.value = getPath(this.params, item.path);
    select.addEventListener('change', (e) => {
      setPath(this.params, item.path, e.target.value);
      this.onChange(item.path, e.target.value);
    });

    const top = document.createElement('div');
    top.className = 'control-top';
    top.appendChild(label);
    row.appendChild(top);
    row.appendChild(select);
    this.inputs[item.path] = { select };
    return row;
  }
}
