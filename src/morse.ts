/** International Morse code. "." = dit, "-" = dah. */
export const MORSE: Readonly<Record<string, string>> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
  I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
  Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', '/': '-..-.',
  '=': '-...-', // BT: section break, used constantly in QSOs
};

/** LCWO's Koch order, so lesson numbers line up with LCWO and other Koch trainers. */
export const KOCH_ORDER: readonly string[] = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];

/** Lesson 1 = K M; each later lesson adds one character. */
export const MAX_LESSON = KOCH_ORDER.length - 1;

export function charsForLesson(lesson: number): string[] {
  const n = Math.max(1, Math.min(lesson, MAX_LESSON)) + 1;
  return KOCH_ORDER.slice(0, n);
}

export function isMorseChar(ch: string): boolean {
  return ch in MORSE;
}
