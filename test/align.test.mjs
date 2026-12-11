import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../align.js', import.meta.url), 'utf8');
const alignEnglish = vm.runInNewContext(`${source}; cozyAlignEnglish`);

const SENTENCES = [
  'Broadcasting again this week from the lakeside', 'I went to get a haircut recently',
  'The same salon for about four years now', 'Never once changed my hairstyle',
  'Shaded areas are extremely slippery', 'Penguins migrate on schedule every year',
  'Kill your speed on the icy road', 'Would you want to raise a penguin',
  'It is happening all over the world', 'Stars flash across the night sky',
  'Aliens travel in a long procession', 'Send your letters through the form',
  'Thank you for listening this week', 'The cinema screen went dark suddenly',
  'Colorful blue and purple flowers', 'Everyone brought shiny stickers today',
];

const cues = texts => texts.map((text, index) => ({ start: index * 3000, end: index * 3000 + 3000, text }));
// The machine translation says the same thing in different words.
const reference = cues(SENTENCES.map(text => `${text.split(' ').reverse().join(' ')} indeed`));

test('keeps a track that already lines up', () => {
  const english = cues(SENTENCES);
  const result = alignEnglish(english, reference);
  assert.equal(result.source, 'uploaded');
  assert.equal(result.cues, english);
});

test('moves lines that slid onto earlier timestamps', () => {
  // The uploaded track dropped line 4, so every later line sits one slot early.
  const english = cues(SENTENCES.filter((_, index) => index !== 4));
  const result = alignEnglish(english, reference);
  assert.equal(result.source, 'realigned');
  for (const cue of result.cues) {
    const slot = SENTENCES.indexOf(cue.text);
    assert.equal(cue.start, slot * 3000, cue.text);
  }
});

test('holds a moved line over the Japanese line it no longer covers', () => {
  const english = cues(SENTENCES.filter((_, index) => index !== 4));
  const { cues: aligned } = alignEnglish(english, reference);
  const before = aligned.find(cue => cue.text === SENTENCES[3]);
  assert.equal(before.end, 5 * 3000);
});

test('places a line with no shared words between its neighbours', () => {
  const texts = [...SENTENCES];
  texts.splice(6, 0, 'Uh-huh');
  const withFiller = cues(texts);
  const english = withFiller.filter((_, index) => index !== 2).map((cue, index) => ({ ...cue, start: index * 3000, end: index * 3000 + 3000 }));
  const result = alignEnglish(english, cues(texts.map(text => text === 'Uh-huh' ? 'Yes yes' : `${text} indeed`)));
  const filler = result.cues.find(cue => cue.text === 'Uh-huh');
  assert.equal(filler.start, 6 * 3000);
});

test('falls back to the translation when nothing matches', () => {
  const english = cues(SENTENCES.map((_, index) => `Unrelated filler sentence number ${index} lorem`));
  const result = alignEnglish(english, reference);
  assert.equal(result.source, 'translated');
  assert.deepEqual([...result.cues], reference);
});

test('keeps the uploaded track when no translation is available', () => {
  const english = cues(SENTENCES);
  assert.equal(alignEnglish(english, undefined).source, 'uploaded');
});

test('leaves English alone past the end of the Japanese track', () => {
  const tail = { start: 99000, end: 102000, text: 'This part has no Japanese' };
  const unrelated = cues(SENTENCES.map((_, index) => `Unrelated filler sentence number ${index} lorem`));
  const result = alignEnglish([...unrelated, tail], reference);
  assert.equal(result.source, 'translated');
  assert.deepEqual(result.cues.at(-1), tail);
});
