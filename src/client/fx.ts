// Konfeti kemenangan (canvas, dibuang sendiri setelah selesai). Menghormati prefers-reduced-motion.
export function burst() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas");
  c.className = "confetti";
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.append(c);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const colors = ["#34d399", "#fbbf24", "#f472b6", "#60a5fa", "#f8fafc", "#a78bfa"];
  const ps = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 120, y: innerHeight * 0.45,
    vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 15 - 4, r: Math.random() * 6 + 4,
    rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, col: colors[Math.floor(Math.random() * colors.length)], round: Math.random() < 0.35,
  }));
  let t = 0;
  const tick = () => {
    t++;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) {
      p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = p.col;
      g.globalAlpha = Math.max(0, 1 - t / 160);
      if (p.round) { g.beginPath(); g.arc(0, 0, p.r / 2, 0, Math.PI * 2); g.fill(); } else g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      g.restore();
    }
    if (t < 160) requestAnimationFrame(tick); else c.remove();
  };
  requestAnimationFrame(tick);
}
