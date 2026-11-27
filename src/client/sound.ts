// Efek suara disintesis dengan WebAudio (tanpa file audio).
let ctx: AudioContext | null = null;
export let soundOn = true;
export function setSound(on: boolean) { soundOn = on; }

function ac(): AudioContext | null {
  if (!soundOn) return null;
  try { ctx ??= new AudioContext(); if (ctx.state === "suspended") void ctx.resume(); return ctx; } catch { return null; }
}
function tone(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, slide = 0) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + when;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
export const sfx = {
  place() { tone(180, 0.12, "triangle", 0.35, 0, -60); tone(900, 0.03, "square", 0.04); },
  flip(i: number) { tone(520 + i * 40, 0.07, "sine", 0.07, 0.06 + i * 0.05); },
  invalid() { tone(140, 0.12, "sawtooth", 0.05); },
  pass() { tone(440, 0.1, "sine", 0.1); tone(330, 0.14, "sine", 0.1, 0.1); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, "triangle", 0.14, i * 0.11)); },
  lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.25, "sine", 0.12, i * 0.14)); },
  click() { tone(660, 0.04, "sine", 0.06); },
  emote() { tone(880, 0.06, "sine", 0.08); tone(1320, 0.08, "sine", 0.06, 0.05); },
};
