/* The app icon: Frostjaw bursting out of the ice, made with the same studio as the menu pictures.
   Studio.appIcon(size, zoom): zoom 1 fills the store icon, about 0.67 suits Android's round and square cut-outs. */
(function () {
  'use strict';
  const G = EmberholdGfx, T = THREE, TAU = Math.PI * 2, ink = '#14203c';
  window.Studio.appIcon = (size, zoom, o) => {
    o = Object.assign({ kind: 'jaw', water: 0, yaw: -0.95, pitch: 0.1, roll: 0.95, fish: 0.83, x: 0.485, y: 0.53, deep: 0.81 }, o);
    const c = Studio.canvas(size, size), g = c.getContext('2d'), S = size;
    // sky with rays
    const sky = g.createRadialGradient(S * 0.5, S * 0.42, S * 0.05, S * 0.5, S * 0.5, S * 0.75);
    sky.addColorStop(0, '#fff3b8'); sky.addColorStop(0.28, '#ffd457'); sky.addColorStop(0.7, '#ff9d2e'); sky.addColorStop(1, '#f07a1c');
    g.fillStyle = sky; g.fillRect(0, 0, S, S);
    g.save(); g.translate(S * 0.5, S * 0.46); g.fillStyle = 'rgba(255,255,255,.22)';
    for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, S, i / 14 * TAU + 0.08, i / 14 * TAU + 0.08 + TAU / 30); g.closePath(); g.fill(); }
    g.restore();
    g.save(); g.translate(S / 2, S / 2); g.scale(zoom, zoom); g.translate(-S * (zoom < 1 ? 0.53 : 0.5), -S / 2);
    const wide = S / zoom * 1.2, left = S / 2 - wide / 2, line = S * 0.022;
    const jag = (cx, cy, rx, ry, n, k, seed) => { g.beginPath(); for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * TAU, r = i % 2 ? 1 - k * (0.6 + 0.4 * Math.sin(i * seed)) : 1; g.lineTo(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r); } g.closePath(); };
    // ice floor
    const ice = g.createLinearGradient(0, S * 0.66, 0, S * 1.05); ice.addColorStop(0, '#e9f9ff'); ice.addColorStop(0.35, '#a5e0fb'); ice.addColorStop(1, '#4fb2ec');
    g.beginPath(); g.moveTo(left, S * 0.735); g.quadraticCurveTo(S / 2, S * 0.665, left + wide, S * 0.735); g.lineTo(left + wide, S / 2 + wide / 2); g.lineTo(left, S / 2 + wide / 2); g.closePath(); g.fillStyle = ice; g.fill();
    g.beginPath(); g.moveTo(left, S * 0.735); g.quadraticCurveTo(S / 2, S * 0.665, left + wide, S * 0.735); g.lineWidth = line; g.strokeStyle = ink; g.stroke();
    // the hole
    jag(S * 0.5, S * 0.83, S * 0.45, S * 0.125, 11, 0.16, 2.3); g.fillStyle = '#f7fdff'; g.fill(); g.lineWidth = line; g.stroke();
    jag(S * 0.5, S * 0.84, S * 0.375, S * 0.09, 11, 0.14, 1.7); const water = g.createLinearGradient(0, S * 0.75, 0, S * 0.93); water.addColorStop(0, '#0d3f78'); water.addColorStop(1, '#1d7fc4'); g.fillStyle = water; g.fill(); g.lineWidth = line * 0.7; g.stroke();
    // the fish, cut off where it comes out of the water
    const px = Math.round(S * o.fish * 1.25), m = new T.Mesh(G.models.fish(o.kind, o.water, true), G.fishMaterial({ water: o.water, kind: o.kind, gold: false, env: Studio.env, size: 1024 }));
    const pic = Studio.shoot(m, px, px, { yaw: o.yaw, pitch: o.pitch, roll: o.roll, outline: 0.017, pad: 0 }); m.geometry.dispose(); m.material.dispose();
    g.save(); g.beginPath(); g.rect(S * 0.135, S / 2 - wide / 2, wide, S * o.deep - (S / 2 - wide / 2)); g.rect(left, S / 2 - wide / 2, wide, S * 0.66 - (S / 2 - wide / 2)); g.ellipse(S * 0.4, S * o.deep, S * 0.27, S * 0.045, 0, 0, Math.PI); g.clip();
    g.drawImage(pic, S * o.x - px / 2, S * o.y - px / 2); g.restore();
    // foam where the body breaks the water
    const foam = [[0.17, 0.822, 0.03], [0.215, 0.838, 0.05], [0.285, 0.868, 0.04], [0.345, 0.858, 0.062], [0.425, 0.878, 0.044], [0.485, 0.862, 0.058], [0.56, 0.872, 0.036], [0.61, 0.842, 0.048], [0.665, 0.826, 0.026]];
    g.fillStyle = ink; for (const [x, y, r] of foam) { g.beginPath(); g.arc(S * x, S * y, S * r + line * 0.8, 0, TAU); g.fill(); }
    g.fillStyle = '#bfe9ff'; for (const [x, y, r] of foam) { g.beginPath(); g.arc(S * x, S * y, S * r, 0, TAU); g.fill(); }
    g.fillStyle = '#ffffff'; for (const [x, y, r] of foam) { g.beginPath(); g.arc(S * x, S * (y - 0.011), S * r * 0.96, 0, TAU); g.fill(); }
    const drop = (x, y, r, a) => { g.save(); g.translate(S * x, S * y); g.rotate(a); g.beginPath(); g.moveTo(0, -S * r * 1.7); g.quadraticCurveTo(S * r, -S * r * 0.4, S * r, S * r * 0.2); g.arc(0, S * r * 0.2, S * r, 0, Math.PI); g.quadraticCurveTo(-S * r, -S * r * 0.4, 0, -S * r * 1.7); g.closePath(); g.fillStyle = '#e8f8ff'; g.fill(); g.lineWidth = line * 0.7; g.lineJoin = 'round'; g.stroke(); g.restore(); };
    [[0.135, 0.745, 0.021, -0.6], [0.7, 0.755, 0.024, 0.6], [0.765, 0.8, 0.016, 0.9]].forEach(k => drop(...k));
    // splash and flying ice
    const chunk = (x, y, r, a) => { g.save(); g.translate(S * x, S * y); g.rotate(a); g.beginPath(); for (const [px2, py] of [[-1, -0.5], [0.1, -0.95], [1, -0.2], [0.6, 0.8], [-0.6, 0.7]]) g.lineTo(px2 * S * r, py * S * r); g.closePath(); g.fillStyle = '#c9f0ff'; g.fill(); g.lineWidth = line * 0.8; g.lineJoin = 'round'; g.stroke(); g.beginPath(); g.moveTo(-1 * S * r, -0.5 * S * r); g.lineTo(0.1 * S * r, -0.95 * S * r); g.lineTo(1 * S * r, -0.2 * S * r); g.lineTo(0, 0.05 * S * r); g.closePath(); g.fillStyle = '#ffffff'; g.globalAlpha = 0.9; g.fill(); g.restore(); };
    [[0.115, 0.6, 0.058, 0.3], [0.13, 0.33, 0.036, -0.5], [0.875, 0.655, 0.064, 1.1], [0.2, 0.13, 0.028, 0.9], [0.9, 0.87, 0.05, -0.4], [0.12, 0.91, 0.052, 0.1]].forEach(k => chunk(...k));
    g.restore();
    return c;
  };
})();
