/**
 * renderer.js
 * --------------------------------------------------------------------------
 * Rendu Canvas 2D. Ne contient AUCUNE logique physique : il dessine l'état
 * courant fourni par la simulation. Le monde (coordonnées physiques) est
 * mis à l'échelle pour tenir dans le canvas (gestion du HiDPI/retina).
 * --------------------------------------------------------------------------
 */
'use strict';

const COLORS = {
  bg: '#0d1117',
  grid: '#1b2230',
  gridStrong: '#27303f',
  target: '#3b9dff',
  targetTrail: '#7fc1ff',
  interceptor: '#ff4d4d',
  interceptorTrail: '#ff9b3d',
  los: '#7a8699',
  velTarget: '#9fd0ff',
  velInterceptor: '#ffc08a',
  accel: '#ffe14d',
  intercept: '#54e08a',
  text: '#c9d4e3',
};

class Renderer {
  constructor(canvas, bounds) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.bounds = bounds; // {w, h} en unités monde
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.options = {
      showTrails: true,
      showVelocity: true,
      showLOS: true,
      showAccel: true,
      showIntercept: true,
      showGrid: true,
    };
    this.resize();
  }

  /** Recalcule la taille du canvas + l'échelle monde→écran (lettrboxé). */
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.viewW = rect.width;
    this.viewH = rect.height;

    // Échelle uniforme pour conserver les proportions du monde.
    this.scale = Math.min(this.viewW / this.bounds.w, this.viewH / this.bounds.h);
    this.offsetX = (this.viewW - this.bounds.w * this.scale) / 2;
    this.offsetY = (this.viewH - this.bounds.h * this.scale) / 2;
  }

  /** Coordonnée monde -> écran. */
  toScreen(p) {
    return {
      x: this.offsetX + p.x * this.scale,
      y: this.offsetY + p.y * this.scale,
    };
  }

  clear() {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
  }

  drawGrid() {
    if (!this.options.showGrid) return;
    const ctx = this.ctx;
    const stepWorld = 100;
    ctx.lineWidth = 1;
    for (let x = 0; x <= this.bounds.w; x += stepWorld) {
      const s = this.toScreen(new Vec2(x, 0));
      const e = this.toScreen(new Vec2(x, this.bounds.h));
      ctx.strokeStyle = (x % 500 === 0) ? COLORS.gridStrong : COLORS.grid;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); ctx.stroke();
    }
    for (let y = 0; y <= this.bounds.h; y += stepWorld) {
      const s = this.toScreen(new Vec2(0, y));
      const e = this.toScreen(new Vec2(this.bounds.w, y));
      ctx.strokeStyle = (y % 500 === 0) ? COLORS.gridStrong : COLORS.grid;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); ctx.stroke();
    }
  }

  drawTrail(trail, color) {
    if (!this.options.showTrails || trail.length < 2) return;
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    const first = this.toScreen(trail[0]);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < trail.length; i++) {
      const s = this.toScreen(trail[i]);
      ctx.lineTo(s.x, s.y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  drawDrone(drone, color, isInterceptor) {
    const ctx = this.ctx;
    const p = this.toScreen(drone.pos);
    const size = 9;
    const a = drone.heading;

    // Triangle orienté selon le cap.
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(a);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.7, size * 0.6);
    ctx.lineTo(-size * 0.7, -size * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Petit contour pour bien distinguer le drone sur les trajectoires.
    ctx.strokeStyle = isInterceptor ? '#ffd0d0' : '#d0e8ff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, size + 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawHitRadius(drone, hitRadius) {
    const ctx = this.ctx;
    const p = this.toScreen(drone.pos);
    ctx.strokeStyle = 'rgba(84,224,138,0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, hitRadius * this.scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawVector(origin, vec, color, scaleFactor = 1) {
    const ctx = this.ctx;
    const o = this.toScreen(origin);
    const tip = this.toScreen(origin.add(vec.scale(scaleFactor)));
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();

    // Pointe de flèche.
    const ang = Math.atan2(tip.y - o.y, tip.x - o.x);
    const head = 7;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x - head * Math.cos(ang - 0.4), tip.y - head * Math.sin(ang - 0.4));
    ctx.lineTo(tip.x - head * Math.cos(ang + 0.4), tip.y - head * Math.sin(ang + 0.4));
    ctx.closePath();
    ctx.fill();
  }

  drawLOS(a, b) {
    if (!this.options.showLOS) return;
    const ctx = this.ctx;
    const sa = this.toScreen(a);
    const sb = this.toScreen(b);
    ctx.strokeStyle = COLORS.los;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(sa.x, sa.y); ctx.lineTo(sb.x, sb.y); ctx.stroke();
    ctx.setLineDash([]);
  }

  drawInterceptPoint(p) {
    if (!this.options.showIntercept || !p) return;
    const ctx = this.ctx;
    const s = this.toScreen(p);
    ctx.strokeStyle = COLORS.intercept;
    ctx.lineWidth = 1.5;
    const r = 7;
    ctx.beginPath(); ctx.moveTo(s.x - r, s.y); ctx.lineTo(s.x + r, s.y);
    ctx.moveTo(s.x, s.y - r); ctx.lineTo(s.x, s.y + r); ctx.stroke();
    ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.stroke();
  }

  /** Rend l'intégralité d'une frame à partir de l'état de simulation. */
  render(sim) {
    this.clear();
    this.drawGrid();

    const { target, interceptor } = sim;

    // Trajectoires.
    this.drawTrail(target.trail, COLORS.targetTrail);
    this.drawTrail(interceptor.trail, COLORS.interceptorTrail);

    // Ligne de visée.
    this.drawLOS(interceptor.pos, target.pos);

    // Point d'interception estimé.
    if (this.options.showIntercept && sim.state === SimState.RUNNING) {
      this.drawInterceptPoint(sim.estimateInterceptPoint());
    }

    // Vecteurs vitesse (échelle visuelle).
    if (this.options.showVelocity) {
      const vScale = 0.5;
      this.drawVector(target.pos, target.vel, COLORS.velTarget, vScale);
      this.drawVector(interceptor.pos, interceptor.vel, COLORS.velInterceptor, vScale);
    }

    // Vecteur accélération commandée de l'intercepteur.
    if (this.options.showAccel && interceptor.lastAccel.length() > 1e-3) {
      this.drawVector(interceptor.pos, interceptor.lastAccel, COLORS.accel, 2.0);
    }

    // Rayon d'interception autour de la cible.
    this.drawHitRadius(target, sim.hitRadius);

    // Drones.
    this.drawDrone(target, COLORS.target, false);
    this.drawDrone(interceptor, COLORS.interceptor, true);
  }
}
