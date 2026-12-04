/**
 * Scoring by aligning sent text against copied text with edit distance, the same idea as `diff`.
 * A dropped character then counts as one miss instead of shifting every character after it.
 */
export type AlignOp =
  | { type: 'match'; sent: string; got: string }
  | { type: 'sub'; sent: string; got: string }
  | { type: 'miss'; sent: string }
  | { type: 'extra'; got: string };

export function align(sent: string, got: string): AlignOp[] {
  const A = [...sent];
  const B = [...got];
  const n = A.length;
  const m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = 0; i <= n; i++) dp[i][0] = i;
  for (let j = 0; j <= m; j++) dp[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j - 1] + cost, dp[i - 1][j] + 1, dp[i][j - 1] + 1);
    }
  }

  const ops: AlignOp[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const same = A[i - 1] === B[j - 1];
      if (dp[i][j] === dp[i - 1][j - 1] + (same ? 0 : 1)) {
        ops.push(same ? { type: 'match', sent: A[i - 1], got: B[j - 1] } : { type: 'sub', sent: A[i - 1], got: B[j - 1] });
        i--;
        j--;
        continue;
      }
    }
    if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      ops.push({ type: 'miss', sent: A[i - 1] });
      i--;
    } else {
      ops.push({ type: 'extra', got: B[j - 1] });
      j--;
    }
  }
  return ops.reverse();
}

export interface CharResult {
  char: string;
  ok: boolean;
}

export interface ScoreResult {
  ops: AlignOp[];
  /** One entry per sent character, in order. */
  results: CharResult[];
  sentCount: number;
  correct: number;
  extras: number;
  accuracy: number;
  /** "sent>got" -> count, e.g. "V>4": 2 means you heard V as 4 twice. */
  confusions: Record<string, number>;
}

const clean = (s: string) => s.toUpperCase().replace(/\s+/g, '');

export function score(sent: string, got: string): ScoreResult {
  const ops = align(clean(sent), clean(got));
  const results: CharResult[] = [];
  const confusions: Record<string, number> = {};
  let extras = 0;
  for (const op of ops) {
    if (op.type === 'extra') {
      extras++;
      continue;
    }
    results.push({ char: op.sent, ok: op.type === 'match' });
    if (op.type === 'sub') {
      const key = `${op.sent}>${op.got}`;
      confusions[key] = (confusions[key] ?? 0) + 1;
    }
  }
  const correct = results.filter((r) => r.ok).length;
  return {
    ops,
    results,
    sentCount: results.length,
    correct,
    extras,
    accuracy: results.length ? correct / results.length : 0,
    confusions,
  };
}

/** Keep the first n non-space characters of text, preserving group spacing. */
export function truncateToChars(text: string, n: number): string {
  let count = 0;
  let out = '';
  for (const ch of text) {
    if (count >= n) break;
    out += ch;
    if (ch !== ' ') count++;
  }
  return out.trim();
}
