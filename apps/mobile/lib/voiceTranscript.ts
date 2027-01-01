/**
 * Merge a live speech result into the transcript kept across Android pauses.
 * After a short silence the recognizer often emits only the new segment, so
 * replacing the kept text would drop earlier words.
 */

function normalize(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

function hasPhrase(haystack: string, needle: string): boolean {
  return ` ${haystack} `.includes(` ${needle} `);
}

/** If next continues or revises the tail of prev, return the stitched phrase. */
function stitchOverlap(prev: string, next: string): string | null {
  const prevWords = prev.split(' ');
  const nextWords = next.split(' ');
  const prevL = prevWords.map((w) => w.toLowerCase());
  const nextL = nextWords.map((w) => w.toLowerCase());
  const max = Math.min(prevL.length, nextL.length);

  for (let k = max; k >= 1; k--) {
    let match = true;
    for (let i = 0; i < k; i++) {
      if (prevL[prevL.length - k + i] !== nextL[i]) {
        match = false;
        break;
      }
    }
    if (match) {
      return [...prevWords.slice(0, prevWords.length - k), ...nextWords].join(
        ' '
      );
    }
  }

  const last = prevL[prevL.length - 1] ?? '';
  const first = nextL[0] ?? '';
  // Interim last word still growing: "dolla" + "dollars for lunch".
  if (last && first !== last && first.startsWith(last)) {
    return [...prevWords.slice(0, -1), ...nextWords].join(' ');
  }
  return null;
}

/** Same utterance, last word rewritten: "coffee forty" → "coffee 40". */
function isLastWordRewrite(prev: string, next: string): boolean {
  const prevWords = prev.toLowerCase().split(' ');
  const nextWords = next.toLowerCase().split(' ');
  if (prevWords.length < 2 || nextWords.length < prevWords.length) return false;
  const stem = prevWords.length - 1;
  for (let i = 0; i < stem; i++) {
    if (prevWords[i] !== nextWords[i]) return false;
  }
  return prevWords[stem] !== nextWords[stem];
}

export function mergeVoiceTranscript(kept: string, incoming: string): string {
  const prev = normalize(kept);
  const next = normalize(incoming);
  if (!next) return prev;
  if (!prev) return next;

  const prevL = prev.toLowerCase();
  const nextL = next.toLowerCase();
  if (prevL === nextL) return prev;

  // Continuation or the recognizer restated the earlier words.
  if (nextL.startsWith(prevL) || hasPhrase(nextL, prevL)) return next;

  // Shortening, or a final that only repeats words we already kept.
  if (prevL.startsWith(nextL) || hasPhrase(prevL, nextL)) return prev;

  const stitched = stitchOverlap(prev, next);
  if (stitched) return stitched;

  if (isLastWordRewrite(prev, next)) return next;

  return `${prev} ${next}`;
}
