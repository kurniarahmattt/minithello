// Pengaturan & simpanan permainan di localStorage.
export interface Settings { sound: boolean; hints: boolean; fast: boolean; name: string; learnDepth: number }
const DEFAULTS: Settings = { sound: true, hints: true, fast: false, name: "", learnDepth: 4 };

export function loadSettings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("mt.settings") ?? "{}") }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s: Settings) { try { localStorage.setItem("mt.settings", JSON.stringify(s)); } catch {} }

export interface SavedGame { mode: "ai" | "learn" | "local"; level: string; human: 1 | -1; moves: number[]; at: number }
export function loadSaved(): SavedGame | null {
  try { const g = JSON.parse(localStorage.getItem("mt.saved") ?? "null"); return g && Array.isArray(g.moves) ? g : null; } catch { return null; }
}
export function saveGame(g: SavedGame | null) {
  try { if (g) localStorage.setItem("mt.saved", JSON.stringify(g)); else localStorage.removeItem("mt.saved"); } catch {}
}

export interface Stats { played: number; won: number; lost: number; draw: number; best: Record<string, number> }
export function loadStats(): Stats {
  try { return { played: 0, won: 0, lost: 0, draw: 0, best: {}, ...JSON.parse(localStorage.getItem("mt.stats") ?? "{}") }; } catch { return { played: 0, won: 0, lost: 0, draw: 0, best: {} }; }
}
export function recordResult(level: string, outcome: 1 | 0 | -1, margin: number) {
  const s = loadStats();
  s.played++;
  if (outcome > 0) { s.won++; s.best[level] = Math.max(s.best[level] ?? 0, margin); } else if (outcome < 0) s.lost++; else s.draw++;
  try { localStorage.setItem("mt.stats", JSON.stringify(s)); } catch {}
}
