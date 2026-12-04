import { MORSE } from './morse';
import { charDuration, type Timing } from './timing';

export type Rng = () => number;
export type ContentMode = 'koch' | 'words' | 'callsigns';

export function weightedPick<T>(items: readonly T[], weights: readonly number[], rng: Rng = Math.random): T {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

export function wordDuration(word: string, timing: Timing): number {
  const letters = [...word].filter((c) => c in MORSE);
  return letters.reduce((t, c) => t + charDuration(c, timing), 0) + Math.max(0, letters.length - 1) * timing.charGap;
}

/** Call next() until the generated text would take `seconds` to send. */
export function fillToDuration(next: () => string, seconds: number, timing: Timing): string {
  const words: string[] = [];
  let t = 0;
  while (t < seconds && words.length < 5000) {
    const w = next();
    t += wordDuration(w, timing) + (words.length ? timing.wordGap : 0);
    words.push(w);
  }
  return words.join(' ');
}

export function kochGroup(chars: readonly string[], weights: readonly number[], size: number, rng: Rng = Math.random): string {
  let s = '';
  for (let i = 0; i < size; i++) s += weightedPick(chars, weights, rng);
  return s;
}

// --- Callsigns -------------------------------------------------------------------------------

const US_1 = ['K', 'N', 'W'];
const US_2 = (
  'AA AB AC AD AE AF AG AI AJ AK AL KA KB KC KD KE KF KG KI KJ KK KM KN KO KQ KR KS KT KU KV KW KX KY KZ ' +
  'NA NB NC ND NE NF NG NI NJ NK NM NN NO NQ NR NS NT NU NV NW NX NY NZ ' +
  'WA WB WC WD WE WF WG WI WJ WK WM WN WO WQ WR WS WT WU WV WW WX WY WZ'
).split(' ');
const DX = ['G', 'M', 'F', 'DL', 'EA', 'I', 'JA', 'VE', 'VK', 'ZL', 'PY', 'LU', 'OH', 'SM', 'ON', 'PA', 'OK', 'SP', 'UA', 'ZS', 'CT', 'EI', 'GM', 'LA', 'OZ', 'HA', 'XE', 'CO', 'KP4', 'KH6', 'KL7'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function randomCallsign(rng: Rng = Math.random): string {
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rng() * a.length)];
  const r = rng();
  let prefix: string;
  let suffixLen: number;
  if (r < 0.35) {
    prefix = pick(US_1);
    suffixLen = rng() < 0.5 ? 2 : 3; // 1x2, 1x3
  } else if (r < 0.75) {
    prefix = pick(US_2);
    suffixLen = 1 + Math.floor(rng() * 3); // 2x1, 2x2, 2x3
  } else {
    prefix = pick(DX);
    suffixLen = 2 + Math.floor(rng() * 2);
  }
  const digit = /\d$/.test(prefix) ? '' : String(Math.floor(rng() * 10));
  let suffix = '';
  for (let i = 0; i < suffixLen; i++) suffix += LETTERS[Math.floor(rng() * 26)];
  let call = prefix + digit + suffix;
  if (rng() < 0.06) call += pick(['/P', '/M', '/QRP', '/4']);
  return call;
}

// --- Words and CW abbreviations ------------------------------------------------------------------

/** Common QSO abbreviations, Q-codes and plain words heard on the air. */
export const CW_WORDS: readonly string[] = [...new Set((
  'CQ DE K KN BK R RST UR ES TNX TU FB OM YL XYL HR QTH QRZ QSL QRS QRQ QRM QRN QSB QSY QRP QRT ' +
  'NAME RIG ANT WX PWR HW CPY SRI AGN PSE RPT GM GA GE GN 73 88 5NN 599 TEST POTA SOTA DX ABT FER ' +
  'HPE CUL CUAGN OP INFO SIG DIPOLE VERT YAGI BEAM WATTS SUN RAIN CLOUDY TEMP HOT COLD ' +
  'THE AND FOR YOU ARE WAS NOT BUT ALL ANY CAN HAD HER ONE OUR OUT DAY GET HAS HIM HIS HOW MAN NEW ' +
  'NOW OLD SEE TWO WAY WHO DID ITS LET PUT SAY SHE TOO USE ME MY NO SO UP US WE AM AN AS AT BE BY ' +
  'GO HE IF IN IS IT OF ON OR TO NC BOAT RADIO KEY PADDLE MORSE CODE STATION ANTENNA WIRE TUNE ' +
  'NICE SURE TIME WORK SIGNAL NOISE LOUD WEAK STRONG MANY THANKS'
).split(/\s+/))];

export function wordsFor(chars: readonly string[]): string[] {
  const set = new Set(chars);
  return CW_WORDS.filter((w) => [...w].every((c) => set.has(c)));
}

export const MIN_WORDS = 8;

export interface ContentOptions {
  seconds: number;
  groupSize: number;
  timing: Timing;
}

/** Returns null when a mode can't produce useful content yet (e.g. too few words from learned chars). */
export function generateContent(
  mode: ContentMode,
  chars: readonly string[],
  weights: readonly number[],
  opts: ContentOptions,
  rng: Rng = Math.random,
): string | null {
  switch (mode) {
    case 'koch':
      return fillToDuration(() => kochGroup(chars, weights, opts.groupSize, rng), opts.seconds, opts.timing);
    case 'words': {
      const words = wordsFor(chars);
      if (words.length < MIN_WORDS) return null;
      return fillToDuration(() => words[Math.floor(rng() * words.length)], opts.seconds, opts.timing);
    }
    case 'callsigns':
      return fillToDuration(() => randomCallsign(rng), opts.seconds, opts.timing);
  }
}

// --- Sending practice -----------------------------------------------------------------------------

/** Realistic QSO fragments. {C} / {D} are replaced with random callsigns. */
const PHRASES: readonly string[] = [
  'CQ CQ CQ DE {C} {C} K',
  'CQ POTA DE {C} {C} K',
  '{D} DE {C} K',
  '{C} DE {D} GM TNX FER CALL',
  'UR RST 579 579 = NAME JIM JIM',
  'QTH NC NC = HW CPY?',
  'R R FB OM = RIG IC7300 ES DIPOLE',
  'WX HR SUNNY ES WARM = TEMP 72F',
  'TNX FER QSO = 73 ES GUD DX',
  '{D} TU 5NN NC',
  'PSE QRS PSE QRS',
  'QRZ? DE {C}',
  'SRI QRM = PSE AGN',
  'UR SIG 599 = QSB HR',
  'NAME IS BOB = OP 20 YRS',
  'FB TNX FER RPT = HPE CUAGN',
  'QSL VIA LOTW = 73',
  'GE OM = TNX FER NICE QSO',
  'ANT IS EFHW AT 30 FT',
  'PWR 100W = BEAM UP 40 FT',
  'BK = R TU',
  'CQ TEST {C}',
  'MY QTH IS NR THE COAST',
  'TNX 73 {D} DE {C} SK',
];

export function randomPhrase(rng: Rng = Math.random): string {
  const p = PHRASES[Math.floor(rng() * PHRASES.length)];
  const c = randomCallsign(rng);
  const d = randomCallsign(rng);
  return p.replaceAll('{C}', c).replaceAll('{D}', d);
}

export type SendMode = 'chars' | 'words' | 'callsigns' | 'phrases' | 'free';

/** A prompt for sending practice, or null when the mode can't produce one yet. */
export function sendPrompt(
  mode: SendMode,
  chars: readonly string[],
  weights: readonly number[],
  groupSize: number,
  rng: Rng = Math.random,
): string | null {
  switch (mode) {
    case 'chars':
      return kochGroup(chars, weights, groupSize, rng);
    case 'words': {
      const words = wordsFor(chars);
      if (words.length < MIN_WORDS) return null;
      const n = 1 + Math.floor(rng() * 2);
      return Array.from({ length: n }, () => words[Math.floor(rng() * words.length)]).join(' ');
    }
    case 'callsigns':
      return randomCallsign(rng);
    case 'phrases':
      return randomPhrase(rng);
    case 'free':
      return null;
  }
}
