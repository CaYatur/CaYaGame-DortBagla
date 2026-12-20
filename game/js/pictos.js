/* Kip resimleri (menü ve "nasıl oynanır"): küçük SVG tahtalar. Renkler CSS değişkenlerinden gelir. */
function grid(cols, rows, filled, extra = '') {
  const s = 64; const pad = 4; const cw = (s - pad * 2) / cols; const ch = (s - pad * 2) / rows; const rad = Math.min(cw, ch) * 0.36;
  let out = `<rect class="pic-frame" x="1" y="1" width="${s - 2}" height="${s - 2}" rx="11"/>`;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const m = filled[r * cols + c];
    const cx = pad + cw * (c + 0.5); const cy = pad + ch * (r + 0.5);
    out += `<circle class="${m === 'R' ? 'pic-r' : m === 'Y' ? 'pic-y' : m === 'B' ? 'pic-b' : 'pic-hole'}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad.toFixed(1)}"/>`;
  }
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${out}${extra}</svg>`;
}

function board(cols, rows, list) {
  const f = new Array(cols * rows).fill(null);
  list.forEach(([r, c, m]) => { f[r * cols + c] = m; });
  return f;
}

const P = {
  classic: () => grid(7, 6, board(7, 6, [[5, 2, 'R'], [5, 3, 'Y'], [4, 3, 'R'], [5, 4, 'R'], [3, 4, 'R'], [4, 4, 'Y'], [5, 5, 'Y'], [4, 5, 'R'], [3, 5, 'Y'], [2, 5, 'R'], [5, 1, 'Y']]),
    '<path class="pic-line" d="M15.9 54.5 L43.3 20.5" transform="translate(0 0)"/>'),
  five: () => grid(9, 7, board(9, 7, [[6, 2, 'R'], [6, 3, 'R'], [6, 4, 'R'], [6, 5, 'R'], [6, 6, 'R'], [5, 3, 'Y'], [5, 4, 'Y'], [6, 1, 'Y'], [5, 5, 'Y'], [4, 4, 'Y'], [6, 7, 'Y']]),
    '<path class="pic-line" d="M18 56.4 L46 56.4"/>'),
  bomb: () => grid(7, 6, board(7, 6, [[5, 2, 'R'], [5, 3, 'Y'], [5, 4, 'R'], [4, 3, 'B'], [4, 2, 'Y'], [4, 4, 'Y'], [5, 5, 'Y'], [5, 1, 'R']]),
    '<g class="pic-blast"><path d="M32 33 l0 -9 M32 33 l7 -6 M32 33 l-7 -6 M32 33 l9 0 M32 33 l-9 0"/></g>'),
  spin: () => `<svg viewBox="0 0 64 64" aria-hidden="true"><g transform="rotate(-18 32 32)">${grid(5, 5, board(5, 5, [[4, 0, 'R'], [4, 1, 'Y'], [4, 2, 'R'], [3, 1, 'R'], [3, 2, 'Y'], [4, 3, 'Y'], [2, 2, 'R']])).replace('<svg viewBox="0 0 64 64" aria-hidden="true">', '').replace('</svg>', '')}</g><path class="pic-arrow" d="M50 8 A26 26 0 0 1 58 30"/><path class="pic-arrow-head" d="M53 27 L58 31 L61 25"/></svg>`,
  pull: () => grid(6, 5, board(6, 5, [[4, 1, 'Y'], [4, 2, 'R'], [3, 2, 'Y'], [2, 2, 'R'], [4, 3, 'Y'], [4, 4, 'R'], [3, 3, 'R']]),
    '<path class="pic-arrow" d="M27.5 50 V62"/><path class="pic-arrow-head" d="M23.5 58 L27.5 62.5 L31.5 58"/>'),
};

export function picto(v) { return (P[v] || P.classic)(); }

export const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="star" d="M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.3l-5.8 3.1 1.2-6.5L2.6 9.4l6.5-.8z"/></svg>';
