// Lines up an uploaded English track with the Japanese one. `reference` is YouTube's
// machine translation of the Japanese track, so it shares the Japanese timing and gives
// the uploaded English lines something in the same language to match against.
const cozyAlignEnglish = (() => {
  const MATCH = 0.2;
  const MIN_MATCHED = 0.3;
  const ASSIGN_BONUS = 0.05;
  const MAX_HOLD = 4000;
  const STEPS = [[1, 0], [0, 1], [1, 1], [1, 2], [1, 3], [2, 1]];
  const STOP_WORDS = new Set(`a an the and or but so of to in on at for with by from as is are was
    were be been am i im you youre he she it its we they me him her us them my your his our their
    this that these those there here what which who do does did dont have has had not no yes oh uh
    um ah hmm yeah okay ok just like well really very too also then than if will would can could
    should about up down out over again all any some one get got go going gonna right`.split(/\s+/));

  function words(text) {
    const tokens = text.toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];
    return tokens.filter(word => word.length > 1 && !STOP_WORDS.has(word))
      .map(word => word.length > 5 ? word.replace(/(?:ing|ed|es|e|s|ly)$/, '') : word.replace(/s$/, ''));
  }

  function similarity(lines, from, count, otherLines, otherFrom, otherCount) {
    const left = new Set(lines.slice(from, from + count).flat());
    const right = new Set(otherLines.slice(otherFrom, otherFrom + otherCount).flat());
    if (!left.size || !right.size) return 0;
    let shared = 0;
    for (const word of left) if (right.has(word)) shared++;
    return 2 * shared / (left.size + right.size);
  }

  // Monotonic alignment: each step matches 1–2 English lines with 1–3 reference lines, or
  // skips one line on either side. Matching earns the word overlap plus a small bonus, so
  // short lines with no shared words ("Uh-huh") still land between their neighbours.
  function align(english, reference) {
    const n = english.length;
    const m = reference.length;
    const width = m + 1;
    const band = Math.max(100, 2 * Math.abs(n - m));
    const score = new Float64Array((n + 1) * width).fill(-Infinity);
    const step = new Int8Array((n + 1) * width).fill(-1);
    score[0] = 0;
    for (let i = 0; i <= n; i++) {
      const center = n ? i * m / n : 0;
      const low = Math.max(0, Math.floor(center - band));
      const high = Math.min(m, Math.ceil(center + band));
      for (let j = low; j <= high; j++) {
        for (let k = 0; k < STEPS.length; k++) {
          const [a, b] = STEPS[k];
          if (i < a || j < b) continue;
          const previous = score[(i - a) * width + j - b];
          if (previous === -Infinity) continue;
          const gain = a && b ? similarity(english, i - a, a, reference, j - b, b) + a * ASSIGN_BONUS : 0;
          if (previous + gain > score[i * width + j]) {
            score[i * width + j] = previous + gain;
            step[i * width + j] = k;
          }
        }
      }
    }
    const blocks = [];
    for (let i = n, j = m; i || j;) {
      const [a, b] = STEPS[step[i * width + j]];
      i -= a;
      j -= b;
      if (a && b) blocks.push({ english: i, englishCount: a, reference: j, referenceCount: b });
    }
    return blocks.reverse();
  }

  const overlaps = (a, b) => a.start < b.end && b.start < a.end;

  function matchesInPlace(lineWords, cue, reference, referenceWords) {
    const alongside = referenceWords.filter((_, index) => overlaps(cue, reference[index]));
    return similarity([lineWords], 0, 1, [alongside.flat()], 0, 1) >= MATCH;
  }

  function alignCovered(english, reference) {
    const englishWords = english.map(cue => words(cue.text));
    const referenceWords = reference.map(cue => words(cue.text));
    const targets = new Array(english.length);
    let matched = 0;
    for (const block of align(englishWords, referenceWords)) {
      const start = reference[block.reference].start;
      const end = reference[block.reference + block.referenceCount - 1].end;
      const sim = similarity(englishWords, block.english, block.englishCount,
        referenceWords, block.reference, block.referenceCount);
      if (sim >= MATCH) matched += block.englishCount;
      if (block.englishCount === 1) {
        targets[block.english] = { start, end, sim };
        continue;
      }
      // Two English lines share one reference line: split its time by text length.
      const [first, second] = english.slice(block.english, block.english + 2);
      const middle = start + (end - start) * first.text.length / (first.text.length + second.text.length);
      targets[block.english] = { start, end: middle, sim };
      targets[block.english + 1] = { start: middle, end, sim };
    }

    const matchedShare = matched / english.length;
    if (matchedShare < MIN_MATCHED) return { cues: reference, source: 'translated', matchedShare };

    // A line moves only when it has no match at its own time and a match at its target.
    // A line with no evidence either way, like "Uh-huh", does what the line before it did.
    const moved = new Set();
    let previousMoved = false;
    const cues = english.flatMap((cue, index) => {
      const target = targets[index];
      if (!target) return previousMoved ? [] : [cue];
      if (overlaps(cue, target) || matchesInPlace(englishWords[index], cue, reference, referenceWords)) {
        previousMoved = false;
      } else if (target.sim >= MATCH) {
        previousMoved = true;
      }
      if (!previousMoved) return [cue];
      const retimed = { ...cue, start: target.start, end: target.end };
      moved.add(retimed);
      return [retimed];
    }).sort((a, b) => a.start - b.start);
    if (!moved.size) return { cues: english, source: 'uploaded', moved: 0, matchedShare };
    // The uploaded track has fewer lines than the Japanese one, so next to a moved line the
    // English stays up until the next line rather than leaving a Japanese line without any.
    cues.forEach((cue, index) => {
      const next = cues[index + 1];
      if (next && (moved.has(cue) || moved.has(next)) && next.start > cue.end
        && next.start - cue.end <= MAX_HOLD) cue.end = next.start;
    });
    return { cues, source: 'realigned', moved: moved.size, matchedShare };
  }

  // Only English inside the stretch the Japanese track covers is judged or replaced: some
  // Japanese tracks stop partway through the video.
  return function alignEnglish(english, reference) {
    if (!reference?.length) return { cues: english, source: 'uploaded' };
    const from = reference[0].start;
    const to = reference.at(-1).end;
    const covered = english.filter(cue => cue.start < to && cue.end > from);
    if (!covered.length) return { cues: english, source: 'uploaded' };
    const result = alignCovered(covered, reference);
    if (result.source === 'uploaded') return { ...result, cues: english };
    const outside = english.filter(cue => cue.start >= to || cue.end <= from);
    return { ...result, cues: [...result.cues, ...outside].sort((a, b) => a.start - b.start) };
  };
})();
