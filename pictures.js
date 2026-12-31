// Violin tuner: the small pictures of what to turn. Drawn as SVG, about 120 x 96, seen from the front with the scroll at the top.

const LIT = '#ffd9a0';
const DARK = '#1c1210';
const WOOD = '#b9521f';
const DIM = '#93705c';
const BONE = '#fdf1df';
const OFF = '#ff9478';

const label = (x, y, name, lit) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${lit ? 15 : 11}" font-weight="700" fill="${DARK}">${name}</text>`;

// Which peg is whose, from the scroll down: A right, D left, E right, G left.
const PEGS = { A: [34, 1], D: [49, -1], E: [65, 1], G: [81, -1] };

function peg(string, turn) {
  const one = (name) => {
    const [y, side] = PEGS[name];
    const lit = name === string;
    const x = 60 + side * 32;
    return `<path d="M${60 - side * 13} ${y}H${x}" stroke="${lit ? LIT : DIM}" stroke-width="4"/><ellipse cx="${x}" cy="${y}" rx="${lit ? 14 : 10}" ry="${lit ? 11 : 7.5}" fill="${lit ? LIT : DIM}"/>${label(x, y + (lit ? 5.4 : 4), name, lit)}`;
  };
  const [y, side] = PEGS[string];
  const x = 60 + side * 54;
  const reach = 15 * turn;
  // The arrow follows the front of the peg: up to the scroll tightens, down from it loosens.
  const arrow = `<path d="M${x} ${y + reach}V${y - reach}M${x - 6} ${y - reach + 7 * turn}L${x} ${y - reach}L${x + 6} ${y - reach + 7 * turn}" fill="none" stroke="${BONE}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<path d="M50 24L48 104H72L70 24Z" fill="${WOOD}"/><path d="M54 27L53 104H67L66 27Z" fill="${DARK}"/>`
    + `<path d="M48 24C44 12 50 3 60 3S76 12 72 24Z" fill="${WOOD}"/><path d="M41 15a7 7 0 0 1 9-7v13a7 7 0 0 1-9-6ZM79 15a7 7 0 0 0-9-7v13a7 7 0 0 0 9-6Z" fill="#8a3211"/>`
    + Object.keys(PEGS).filter((n) => n !== string).map(one).join('') + one(string) + arrow;
}

const SCREWS = { G: 18, D: 46, A: 74, E: 102 };

function tuner(string, turn) {
  const strings = Object.values(SCREWS).map((x) => `<path d="M${x} 0V34" stroke="${BONE}" stroke-opacity=".55" stroke-width="2"/>`).join('');
  const one = (name) => {
    const lit = name === string;
    return `<circle cx="${SCREWS[name]}" cy="44" r="${lit ? 11 : 7}" fill="${lit ? LIT : DIM}"/>${label(SCREWS[name], lit ? 49.4 : 48, name, lit)}`;
  };
  // Round the screw: clockwise tightens.
  const at = (deg) => [SCREWS[string] + turn * 17.5 * Math.cos((deg * Math.PI) / 180), 44 + 17.5 * Math.sin((deg * Math.PI) / 180)].map((v) => v.toFixed(1)).join(' ');
  const [ex, ey] = at(28).split(' ').map(Number);
  const arrow = `<path d="M${at(-208)}A17.5 17.5 0 1 ${turn > 0 ? 1 : 0} ${at(28)}M${ex + turn * 7.5} ${ey - 5.5}L${ex} ${ey}L${ex - turn * 3.5} ${ey - 9}" fill="none" stroke="${BONE}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `${strings}<path d="M-3 26Q60 14 123 26L82 102H38Z" fill="${DARK}" stroke="${WOOD}" stroke-width="3"/>`
    + Object.keys(SCREWS).filter((n) => n !== string).map(one).join('') + one(string) + arrow;
}

function bow(string) {
  const strings = Object.entries(SCREWS).map(([n, x]) => {
    const at = 60 + (x - 60) * 0.6;
    return `<path d="M${at} 4V74" stroke="${n === string ? LIT : BONE}" stroke-opacity="${n === string ? 1 : 0.45}" stroke-width="${n === string ? 5 : 2.5}"/>`
      + `<text x="${at}" y="91" text-anchor="middle" font-size="${n === string ? 16 : 12}" font-weight="700" fill="${n === string ? LIT : DIM}">${n}</text>`;
  }).join('');
  return `${strings}<path d="M4 34L108 42" stroke="${BONE}" stroke-width="3"/><path d="M4 32Q56 24 114 35" fill="none" stroke="${WOOD}" stroke-width="5" stroke-linecap="round"/><path d="M101 34h13v11h-13Z" fill="${DARK}" stroke="${WOOD}" stroke-width="2"/>`;
}

const tick = `<circle cx="60" cy="48" r="32" fill="#0a5a3a" stroke="${BONE}" stroke-width="5"/><path d="M45 49l11 12 21-25" fill="none" stroke="${BONE}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;

/** tool: 'peg', 'tuner', 'bow' or 'done'. turn: 1 tightens, -1 loosens. -> the inside of an <svg viewBox="-7 0 134 100"> */
export function picture(tool, string, turn) {
  if (tool === 'peg') return peg(string, turn);
  if (tool === 'tuner') return tuner(string, turn);
  return tool === 'done' ? tick : bow(string);
}

/** Where to press and where to bow. The fingers are where they are on a full-size violin; the rest is squeezed together. touched: strings that the bow should leave alone. -> for viewBox="0 0 150 210" */
export function board({ string, finger, low }, touched = []) {
  const X = { G: 42, D: 68, A: 94, E: 120 };
  const Y = [0, 74, low ? 96 : 117, 136];          // 36, 68 (low: 52) and 82 mm from the nut, when the string is 328 mm long
  const strings = Object.keys(X).map((n) => {
    const lit = n === string;
    const off = touched.includes(n);
    return `<path d="M${X[n]} 25V210" stroke="${lit ? LIT : off ? OFF : BONE}" stroke-opacity="${lit || off ? 1 : 0.4}" stroke-width="${lit ? 5 : off ? 3 : 2}"/>`
      + `<text x="${X[n]}" y="17" text-anchor="middle" font-size="${lit ? 19 : 14}" font-weight="700" fill="${lit ? LIT : off ? OFF : '#d9c3ae'}">${n}</text>`;
  }).join('');
  const places = [1, 2, 3].map((f) => `<path d="M30 ${Y[f]}H132" stroke="${BONE}" stroke-opacity=".28" stroke-width="1.5" stroke-dasharray="3 4"/>`
    + `<text x="13" y="${Y[f] + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="${f === finger ? LIT : '#d9c3ae'}">${low && f === 2 ? 'L2' : f}</text>`).join('');
  const x = X[string];
  const press = finger ? `<circle cx="${x}" cy="${Y[finger]}" r="13" fill="${LIT}" stroke="${DARK}" stroke-width="2.5"/><text x="${x}" y="${Y[finger] + 6.5}" text-anchor="middle" font-size="18" font-weight="700" fill="${DARK}">${finger}</text>` : '';
  const cross = touched.map((n) => `M${X[n] - 7} 179L${X[n] + 7} 193M${X[n] + 7} 179L${X[n] - 7} 193`).join('');
  return `<rect x="0" y="158" width="150" height="52" fill="#8a3211"/><path d="M29 25H133L137 163H25Z" fill="#33211c"/><path d="M27 25H135" stroke="${BONE}" stroke-width="4"/>`
    + `${places}${strings}<path d="M2 186H148" stroke="${BONE}" stroke-width="5"/><path d="M2 180H148" stroke="${WOOD}" stroke-width="4"/>`
    + `<circle cx="${x}" cy="186" r="7" fill="${LIT}" stroke="${DARK}" stroke-width="2"/>`
    + (cross && `<path d="${cross}" stroke="${DARK}" stroke-width="9" stroke-linecap="round"/><path d="${cross}" stroke="${OFF}" stroke-width="5" stroke-linecap="round"/>`) + press;
}
