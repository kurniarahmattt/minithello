// Helper DOM kecil. Semua teks dimasukkan lewat textContent (aman dari XSS).
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, unknown> & { class?: string; on?: Record<string, (e: any) => void>; dataset?: Record<string, string> };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = String(v);
      else if (k === "on") for (const [ev, fn] of Object.entries(v as Record<string, (e: Event) => void>)) el.addEventListener(ev, fn);
      else if (k === "dataset") Object.assign(el.dataset, v);
      else if (k === "style") for (const [p, val] of Object.entries(v as Record<string, string>)) el.style.setProperty(p, val);
      else if (k in el && typeof v !== "string") (el as any)[k] = v;
      else el.setAttribute(k, v === true ? "" : String(v));
    }
  }
  append(el, children);
  return el;
}
export function append(el: Element, children: (Child | Child[])[]) {
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export function clear(el: Element) { while (el.firstChild) el.removeChild(el.firstChild); }
export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T | null;

let toastTimer = 0;
export function toast(msg: string, ms = 2600) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove("show"), ms);
}

/** Modal sederhana. Mengembalikan fungsi untuk menutup. */
export function modal(content: Node, opts: { onClose?: () => void; dismissable?: boolean; cls?: string } = {}): () => void {
  const prev = document.activeElement as HTMLElement | null;
  const close = () => { wrap.classList.add("closing"); setTimeout(() => wrap.remove(), 180); document.removeEventListener("keydown", onKey); opts.onClose?.(); prev?.focus?.(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && opts.dismissable !== false) close(); };
  const card = h("div", { class: "modal-card " + (opts.cls ?? ""), role: "dialog", "aria-modal": "true" }, content);
  const wrap = h("div", { class: "modal", on: { click: (e: MouseEvent) => { if (e.target === wrap && opts.dismissable !== false) close(); } } }, card);
  document.body.append(wrap);
  document.addEventListener("keydown", onKey);
  requestAnimationFrame(() => (card.querySelector("button, input, [tabindex]") as HTMLElement | null)?.focus());
  return close;
}

export function fmtScore(v: number): string {
  if (Math.abs(v) >= 99000) {
    const d = Math.abs(v) - 100000;
    return v > 0 ? `Menang +${Math.max(0, d)}` : v < 0 ? `Kalah −${Math.max(0, d)}` : "Seri";
  }
  return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(Math.round(v));
}
