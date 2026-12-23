'use strict';

// Checks that each tab holds a chant for that part of the Mass. Several chants share
// their opening words (there is an Anima nostra for the Gradual, the Alleluia and the
// Offertory), so the wrong melody can sit under the right words.

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { createContext, runInContext } = require('node:vm');

const context = createContext({ window: {} });
for (const file of ['introits', 'introits-1962', 'common-introits', 'propers', 'propers-1962', 'common-propers']) {
  runInContext(readFileSync(join(__dirname, '..', 'data', `${file}.js`), 'utf8'), context, { filename: file });
}
const { INTROITS, INTROITS_1962, COMMON_INTROITS, PROPERS, PROPERS_1962, COMMON_PROPERS } = context.window;

// Every sung proper as { where, part, entry }.
const chants = [];
for (const table of [INTROITS, INTROITS_1962, COMMON_INTROITS]) {
  for (const key of Object.keys(table)) chants.push({ where: key, part: 'introit', entry: table[key] });
}
for (const table of [PROPERS, PROPERS_1962, COMMON_PROPERS]) {
  for (const key of Object.keys(table)) {
    for (const part of Object.keys(table[key])) chants.push({ where: key, part, entry: table[key][part] });
  }
}

const record = (entry) => (/GregoBase #(\d+)/.exec(entry.source || '') || [])[1];

// The words under the notes, and the same letters from the Latin shown below the score.
const letters = (text) => text.normalize('NFD').toLowerCase()
  .replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/[^a-z]/g, '').replace(/j/g, 'i');
const sung = (gabc) => letters(gabc.replace(/\([^)]*\)/g, '').replace(/ ij\./g, ''));

test('no GregoBase record is used for two different parts of the Mass', () => {
  const partOf = new Map();
  for (const { where, part, entry } of chants) {
    const id = record(entry);
    if (!id) continue;
    if (!partOf.has(id)) partOf.set(id, part);
    assert.equal(part, partOf.get(id), `GregoBase #${id} under ${where}`);
  }
});

test('every Alleluia begins with the word Alleluia', () => {
  for (const { where, part, entry } of chants) {
    if (part === 'alleluia') assert.match(sung(entry.gabc), /^alleluia/, where);
  }
});

// GregoBase labels each record with its part ("office-part") and its page in the 1961
// Graduale Romanum: https://gregobase.net/chant/374 and so on.
const expected = [
  [INTROITS['nos-autem'], 374], [INTROITS_1962['nos-autem'], 374], // Introitus, p. 201
  [INTROITS['triumph-cross'], 374], [INTROITS_1962['triumph-cross'], 374],
  [INTROITS.lawrence, 544], [INTROITS_1962.lawrence, 544], // Introitus, p. 576
  [PROPERS['holy-innocents'].gradual, 432], [PROPERS_1962['holy-innocents'].gradual, 432], // Graduale, p. 41
  [PROPERS_1962['easter-cantate'].alleluia, 159], // Alleluia, p. 269
  [PROPERS_1962['easter-cantate'].communion, 39], // Communio, p. 270
  [PROPERS_1962['pent-18'].communion, 404], // Communio, p. 374
  [PROPERS_1962['holy-name'].communion, 8], // Communio, p. 55
  [COMMON_PROPERS['common-martyr-paschal'].alleluia, 762], // Alleluia, p. [16]
  [COMMON_PROPERS['common-martyr-2-paschal'].alleluia, 762],
  [COMMON_PROPERS['common-martyr-paschal'].offertory, 1382], // Offertorium, p. [17]
  [COMMON_PROPERS['common-martyr-2-paschal'].offertory, 1382],
];

test('chants that share their opening words use the record for their own part', () => {
  for (const [entry, id] of expected) assert.equal(record(entry), String(id), entry.mode);
});

test('the Latin shown for those chants is the Latin sung', () => {
  for (const [entry] of expected) assert.equal(letters(entry.latin), sung(entry.gabc), entry.mode);
});
