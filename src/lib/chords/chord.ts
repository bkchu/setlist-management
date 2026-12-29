type Note = { letter: number; accidental: number };
type ParsedChord = { root: Note; quality: string; bass?: Note };
type KeyShift = { from: string; to: string };

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const LETTER_SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const SEMITONES_PER_OCTAVE = 12;
const FLAT_KEYS = ["F", "Bb", "Eb", "Ab", "Db", "Gb"];
const HIGHEST_CAPO = 7;
const OPEN_SHAPES = ["C", "A", "G", "E", "D"];
const NOTE_PATTERN = "[A-G](?:#|b)?";
const QUALITY_PATTERN =
  "(?:maj|min|dim|aug|sus|add|omit|no|m|M|Δ|°|ø|\\+|-|#|b|\\d|\\(|\\)|,| )*";
const CHORD_PATTERN = new RegExp(`^(${NOTE_PATTERN})(${QUALITY_PATTERN})(?:/(${NOTE_PATTERN}))?$`);
const BASS_ONLY_PATTERN = new RegExp(`^/(${NOTE_PATTERN})$`);

/** Writes the different sharp and flat signs people paste or type as plain # and b. */
function normalizeAccidentals(text: string): string {
  return text.trim().replaceAll("♯", "#").replaceAll("♭", "b");
}

/** Reads a note name that already matched the note pattern. */
function toNote(name: string): Note {
  const accidentals: Record<string, number> = { "#": 1, b: -1 };

  return { letter: LETTERS.indexOf(name[0]), accidental: accidentals[name[1]] ?? 0 };
}

/** Returns how many semitones a note sits above C, from 0 to 11. */
function toSemitone({ letter, accidental }: Note): number {
  return (LETTER_SEMITONES[letter] + accidental + SEMITONES_PER_OCTAVE) % SEMITONES_PER_OCTAVE;
}

/** Splits a chord name into root, quality and bass, or returns undefined when it is not a chord the app can move. */
function parseChord(text: string): ParsedChord | undefined {
  const match = CHORD_PATTERN.exec(normalizeAccidentals(text));

  if (!match) {
    return undefined;
  }

  const [, root, quality, bass] = match;

  return { root: toNote(root), quality, bass: bass ? toNote(bass) : undefined };
}

/** Tells whether a text is a chord, or a bass note alone such as "/F#", that the app can move to another key. */
function isChord(text: string): boolean {
  return parseChord(text) !== undefined || BASS_ONLY_PATTERN.test(normalizeAccidentals(text));
}

/** Returns the pitch of a key's home note from 0 to 11, for major and minor keys alike. */
function getKeySemitone(key: string): number | undefined {
  const root = parseChord(key)?.root;

  return root ? toSemitone(root) : undefined;
}

/** Tells whether two keys start on the same pitch, so F# and Gb count as one. */
function isSameKey(first: string, second: string): boolean {
  const semitone = getKeySemitone(first);

  return semitone !== undefined && semitone === getKeySemitone(second);
}

/** Tells whether a chart filed under a key can hold chords read as the other key: the same home note, or the minor key that shares its notes. */
function isLabelForKey(label: string, readKey: string): boolean {
  const labelSemitone = getKeySemitone(label);
  const readSemitone = getKeySemitone(readKey);

  if (labelSemitone === undefined || readSemitone === undefined) {
    return false;
  }

  const isRelativeMinor =
    readKey.endsWith("m") && (readSemitone + 3) % SEMITONES_PER_OCTAVE === labelSemitone;

  return labelSemitone === readSemitone || isRelativeMinor;
}

/** Spells a note the plain way when moving it gave a double sharp or flat, or a name such as E# or Cb that nobody writes on a chart. */
function simplifyNote(note: Note, targetKey: string): Note {
  const isOddName =
    Math.abs(note.accidental) > 1 ||
    (note.accidental === 1 && ["E", "B"].includes(LETTERS[note.letter])) ||
    (note.accidental === -1 && ["C", "F"].includes(LETTERS[note.letter]));

  if (!isOddName) {
    return note;
  }

  const semitone = toSemitone(note);
  const natural = LETTER_SEMITONES.indexOf(semitone);

  if (natural !== -1) {
    return { letter: natural, accidental: 0 };
  }

  return FLAT_KEYS.includes(targetKey)
    ? { letter: LETTER_SEMITONES.indexOf(semitone + 1), accidental: -1 }
    : { letter: LETTER_SEMITONES.indexOf(semitone - 1), accidental: 1 };
}

/** Writes a note as its name. */
function toName({ letter, accidental }: Note): string {
  return LETTERS[letter] + { "-1": "b", "0": "", "1": "#" }[String(accidental) as "-1" | "0" | "1"];
}

/** Moves a note the distance between two keys, counting letters as well as semitones so the result is spelled for the new key. */
function moveNote(note: Note, from: Note, to: Note, targetKey: string): string {
  const letter = (note.letter + to.letter - from.letter + LETTERS.length) % LETTERS.length;
  const semitone =
    (toSemitone(note) + toSemitone(to) - toSemitone(from) + SEMITONES_PER_OCTAVE) %
    SEMITONES_PER_OCTAVE;
  const distance = semitone - LETTER_SEMITONES[letter];
  const half = SEMITONES_PER_OCTAVE / 2;
  const accidental =
    distance > half
      ? distance - SEMITONES_PER_OCTAVE
      : distance < -half
        ? distance + SEMITONES_PER_OCTAVE
        : distance;

  return toName(simplifyNote({ letter, accidental }, targetKey));
}

/** Rewrites a chord name in another key, or returns it unchanged when it is not a chord the app can move. */
function transposeChord(text: string, { from, to }: KeyShift): string {
  const normalized = normalizeAccidentals(text);
  const fromNote = parseChord(from)?.root;
  const toNoteOfKey = parseChord(to)?.root;

  if (!fromNote || !toNoteOfKey) {
    return normalized;
  }

  const move = (note: Note) => moveNote(note, fromNote, toNoteOfKey, to);
  const bassOnly = BASS_ONLY_PATTERN.exec(normalized);

  if (bassOnly) {
    return `/${move(toNote(bassOnly[1]))}`;
  }

  const chord = parseChord(normalized);

  if (!chord) {
    return normalized;
  }

  return `${move(chord.root)}${chord.quality}${chord.bass ? `/${move(chord.bass)}` : ""}`;
}

/** Counts the frets from shapes in one key up to the team's key, however high that is. */
function countFrets(teamKey: string, shapeKey: string): number | undefined {
  const team = getKeySemitone(teamKey);
  const shape = getKeySemitone(shapeKey);

  return team === undefined || shape === undefined
    ? undefined
    : (team - shape + SEMITONES_PER_OCTAVE) % SEMITONES_PER_OCTAVE;
}

/** Returns the fret a capo goes on so shapes in one key sound in the team's key, or undefined when that is no capo or too high to play. */
function getCapoFret(teamKey: string, shapeKey: string): number | undefined {
  const fret = countFrets(teamKey, shapeKey);

  return fret && fret > 0 && fret <= HIGHEST_CAPO ? fret : undefined;
}

/** Tells whether a key is played in open shapes, so a guitar needs no capo for it. */
function isOpenShape(key: string): boolean {
  return OPEN_SHAPES.some((shape) => isSameKey(shape, key));
}

/** Lists the open shapes every guitarist knows that a capo turns into a key, the lowest fret first. */
function listCapoShapes(teamKey: string): Array<{ key: string; fret: number }> {
  return OPEN_SHAPES.flatMap((key) => {
    const fret = getCapoFret(teamKey, key);

    return fret ? [{ key, fret }] : [];
  }).sort((first, second) => first.fret - second.fret);
}

export {
  countFrets,
  getCapoFret,
  getKeySemitone,
  isChord,
  isLabelForKey,
  isOpenShape,
  isSameKey,
  listCapoShapes,
  transposeChord,
};
export type { KeyShift };
