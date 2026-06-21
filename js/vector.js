/**
 * vector.js
 * --------------------------------------------------------------------------
 * Petite bibliothèque de vecteurs 2D immuables (style "value object").
 * Toutes les opérations renvoient un NOUVEAU Vec2 : aucun effet de bord,
 * ce qui rend la physique facile à raisonner et à tester.
 * --------------------------------------------------------------------------
 */
'use strict';

class Vec2 {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }

  static fromAngle(angle, magnitude = 1) {
    return new Vec2(Math.cos(angle) * magnitude, Math.sin(angle) * magnitude);
  }

  clone() { return new Vec2(this.x, this.y); }

  add(v) { return new Vec2(this.x + v.x, this.y + v.y); }
  sub(v) { return new Vec2(this.x - v.x, this.y - v.y); }
  scale(s) { return new Vec2(this.x * s, this.y * s); }

  dot(v) { return this.x * v.x + this.y * v.y; }
  /** Produit vectoriel 2D (scalaire) : utile pour la vitesse angulaire de la LOS. */
  cross(v) { return this.x * v.y - this.y * v.x; }

  length() { return Math.hypot(this.x, this.y); }
  lengthSq() { return this.x * this.x + this.y * this.y; }

  angle() { return Math.atan2(this.y, this.x); }

  normalized() {
    const len = this.length();
    return len > 1e-9 ? new Vec2(this.x / len, this.y / len) : new Vec2(0, 0);
  }

  /** Vecteur perpendiculaire (rotation de +90°). */
  perp() { return new Vec2(-this.y, this.x); }

  /** Limite la norme à `max`. */
  limit(max) {
    const len = this.length();
    return len > max && len > 1e-9 ? this.scale(max / len) : this.clone();
  }

  rotate(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return new Vec2(this.x * c - this.y * s, this.x * s + this.y * c);
  }
}

/** Plus petite différence angulaire signée dans [-PI, PI]. */
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Restreint une valeur à l'intervalle [min, max]. */
function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}
