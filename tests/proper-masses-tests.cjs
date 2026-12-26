'use strict';

// Checks the proper Masses of St. Ignatius, the Chair of St. Peter and St. Nicholas in both
// calendars: the days they fall on, the chants app.js offers for them, and the words under
// the notes.

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { createContext, runInContext } = require('node:vm');

// app.js draws the page as it loads. This stand-in accepts whatever it does to the page,
// so the functions that choose the chants can run without a browser.
function pageStub() {
  return new Proxy(function () {}, {
    get(target, name) {
      if (name === Symbol.toPrimitive) return () => '';
      if (name === Symbol.iterator) return function* () {};
      if (!(name in target)) target[name] = pageStub();
      return target[name];
    },
    apply: () => pageStub(),
    construct: () => pageStub(),
  });
}

function loadApp(calendar) {
  const search = `?date=2026-07-01&cal=${calendar}`;
  const document = pageStub();
  document.baseURI = 'http://localhost/';
  const window = { matchMedia: () => pageStub(), addEventListener() {}, ChantPlayback: pageStub(), ChantRender: pageStub() };
  const context = createContext({
    window, Date, URL, URLSearchParams, setTimeout, clearTimeout, console,
    document, navigator: pageStub(), history: pageStub(), getComputedStyle: () => pageStub(),
    MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} },
    fetch: () => new Promise(() => {}), // the sermon index, not needed here
    localStorage: { getItem: () => null, setItem() {} },
    location: { href: `http://localhost/${search}`, search },
  });
  const files = ['calendar.js', 'calendar-1962.js', 'data/introits.js', 'data/propers.js',
    'data/introits-1962.js', 'data/propers-1962.js', 'data/orations-1962.js',
    'data/common-introits.js', 'data/common-propers.js', 'app.js'];
  for (const file of files) {
    runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), context, { filename: file });
  }
  return context;
}

const app = loadApp('1962');
const resolve = app.window.RESOLVE_DAY_1962;
const partsOn = (date) => Array.from(app.partsForDay(resolve(date)));
const modern = loadApp('modern');
const resolveModern = modern.window.RESOLVE_DAY_MODERN;
const modernPartsOn = (date) => Array.from(modern.partsForDay(resolveModern(date)));
const modernTitlesOn = (date) => modernPartsOn(date).map((p) => `${p.part}: ${p.entry.title}`);
const titlesOn = (date) => partsOn(date).map((p) => `${p.part}: ${p.entry.title}`);

// Dates from GCatholic's 1962 Missal calendars, as in model-tests.cjs:
// https://gcatholic.org/calendar/2024/Extraordinary-en (and 2025, 2026, 2027)
test('the three feasts fall on the days the 1962 calendar gives them', () => {
  const days = [
    ['ignatius-antioch', 'red', ['2024-02-01', '2025-02-01', '2027-02-01']],
    ['chair-peter', 'white', ['2024-02-22', '2025-02-22', '2027-02-22']],
    ['nicholas', 'white', ['2024-12-06', '2025-12-06', '2027-12-06']],
  ];
  for (const [dayKey, color, dates] of days) {
    for (const date of dates) {
      const day = resolve(date);
      assert.equal(day.dayKey, dayKey, date);
      assert.equal(day.color, color, date);
    }
  }
});

test('a Sunday keeps its own Mass when one of the feasts falls on it', () => {
  assert.equal(resolve('2026-02-01').dayKey, 'septuagesima');
  assert.equal(resolve('2026-02-22').dayKey, 'lent-1');
  assert.equal(resolve('2026-12-06').dayKey, 'populus-sion');
});

// 1960 rubrics: Ash Wednesday outranks every feast; a class II feast outranks the
// class III weekdays after it, and a class III feast does not.
test('class II feasts are kept on the weekdays after Ash Wednesday', () => {
  assert.equal(resolve('2023-02-22').dayKey, 'misereris');
  assert.equal(resolve('2042-02-22').dayKey, 'chair-peter');
  assert.equal(resolve('2023-02-24').orationsKey, 'matthias');
  assert.equal(resolve('2027-02-12').title, 'Friday after Ash Wednesday'); // Seven Founders, class III
});

test('Ignatius has an Alleluia before Septuagesima and a Tract after it', () => {
  const rest = ['offertory: Gloria et honore', 'communion: Frumentum Christi'];
  const start = ['introit: Mihi autem absit', 'gradual: Ecce sacerdos magnus'];
  assert.deepEqual(titlesOn('2025-02-01'), [...start, 'alleluia: Christo confixus sum', ...rest]);
  assert.deepEqual(titlesOn('2027-02-01'), [...start, 'tract: Desiderium animae ejus', ...rest]);
});

test('the Chair of Peter always has a Tract', () => {
  const expected = ['introit: Statuit ei Dominus', 'gradual: Exaltent eum in ecclesia', 'tract: Tu es Petrus',
    'offertory: Tu es Petrus', 'communion: Tu es Petrus'];
  for (const date of ['2024-02-22', '2025-02-22', '2038-02-22', '2042-02-22']) {
    assert.deepEqual(titlesOn(date), expected, date);
  }
});

test('Nicholas has an Alleluia in Advent', () => {
  assert.deepEqual(titlesOn('2027-12-06'), ['introit: Statuit ei Dominus', 'gradual: Inveni David servum meum',
    'alleluia: Justus ut palma', 'offertory: Veritas mea', 'communion: Semel juravi']);
});

test('each feast has its own prayers', () => {
  const names = { '2027-02-01': /Ignáti/, '2027-02-22': /Petr/, '2027-12-06': /Nicol/ };
  for (const [date, name] of Object.entries(names)) {
    const { entry, from } = app.pickOrations(resolve(date));
    assert.equal(from, null, date);
    for (const prayer of ['collect', 'secret', 'postcommunion']) assert.match(entry[prayer].latin, name, `${date} ${prayer}`);
  }
});

// The Requiem has only a Tract and is sung outside Lent, so the season must not hide it.
test('a Mass with one of the two chants keeps it all year', () => {
  assert.ok(partsOn('2026-11-02').some((p) => p.part === 'tract'));
  assert.ok(!partsOn('2026-11-02').some((p) => p.part === 'alleluia'));
});

// Reduce the score and the Latin line to bare letters, so only the words are compared.
function letters(text) {
  return text.normalize('NFD').toLowerCase().replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/[^a-z]/g, '');
}
function sung(gabc) {
  return letters(gabc.replace(/\([^)]*\)/g, '').replace(/\bij\./g, ''));
}
test('the Latin shown matches the words under the notes', () => {
  for (const [parts, date] of [[partsOn, '2025-02-01'], [partsOn, '2027-02-01'], [partsOn, '2027-02-22'],
    [partsOn, '2027-12-06'], [modernPartsOn, '2028-02-22'], [modernPartsOn, '2027-02-22'],
    [modernPartsOn, '2028-10-17'], [modernPartsOn, '2027-12-06']]) {
    for (const { part, entry } of parts(date)) {
      assert.equal(letters(entry.latin), sung(entry.gabc), `${date} ${part}`);
      if (part !== 'introit') continue;
      assert.ok(entry.fullGabc.startsWith(entry.gabc), `${date}: the full introit starts with the antiphon`);
      const verse = sung(entry.fullGabc.slice(entry.gabc.length));
      const ending = entry.verse.gloriaPatri ? 'gloriapatrieuouae' : 'nosautem'; // Ignatius, modern: antiphon repeated
      assert.equal(verse, 'ps' + letters(entry.verse.latin) + ending, `${date} psalm verse`);
    }
  }
});

// Graduale Romanum 1974: pp. 548-550 (the Chair of Peter), 616-617 (Ignatius), 627 (Nicholas).
// The Chair's Tract is the one in the Common of Apostles, pp. 432-433.
test('the modern Masses have the chants the 1974 Graduale assigns', () => {
  const chair = (verse) => ['introit: Statuit ei Dominus', 'gradual: Exaltent eum in ecclesia', verse,
    'offertory: In omnem terram', 'communion: Tu es Petrus'];
  assert.deepEqual(modernTitlesOn('2028-02-22'), chair('alleluia: Rogavi pro te'));
  assert.deepEqual(modernTitlesOn('2027-02-22'), chair('tract: Desiderium animae ejus'));
  assert.deepEqual(modernTitlesOn('2028-10-17'), ['introit: Nos autem gloriari', 'gradual: Ecce sacerdos magnus',
    'alleluia: Qui sequitur me', 'offertory: Gloria et honore', 'communion: Frumentum Christi']);
  assert.deepEqual(modernTitlesOn('2027-12-06'), ['introit: Statuit ei Dominus', 'gradual: Inveni David servum meum',
    'alleluia: Justus ut palma', 'offertory: Veritas mea', 'communion: Semel juravi']);
});

test('the modern feasts give way to Sundays and Ash Wednesday', () => {
  const feasts = { '02-22': 'chair-peter', '10-17': 'ignatius-antioch', '12-06': 'nicholas' };
  for (let year = 2024; year <= 2060; year += 1) {
    for (const [monthDay, key] of Object.entries(feasts)) {
      const day = resolveModern(`${year}-${monthDay}`);
      if (day.isSunday || day.title === 'Ash Wednesday') assert.notEqual(day.dayKey, key, day.date);
      else assert.equal(day.dayKey, key, day.date);
    }
  }
  assert.equal(resolveModern('2026-02-22').dayKey, 'lent-1');
  assert.equal(resolveModern('2023-02-22').dayKey, 'misereris');
  assert.equal(resolveModern('2027-10-17').dayKey, 'ot-29');
  assert.equal(resolveModern('2026-12-06').dayKey, 'populus-sion');
});

// General Instruction of the Roman Missal, 355a: within the Christmas octave the Mass is
// that of the day. On a Sunday, December 31 is the Holy Family.
test('modern December 31 keeps the octave Mass and names St. Sylvester, except on a Sunday', () => {
  for (let year = 2024; year <= 2040; year += 1) {
    const day = resolveModern(`${year}-12-31`);
    if (day.isSunday) {
      assert.equal(day.dayKey, 'holy-family', day.date);
      assert.equal(day.commemoration, undefined, day.date);
    } else {
      assert.equal(day.commemoration, 'Commemoration of St. Sylvester I, Pope', day.date);
      assert.deepEqual(modernTitlesOn(day.date), modernTitlesOn(`${year}-12-25`), day.date);
    }
  }
  assert.equal(resolveModern('2027-12-30').commemoration, undefined);
});
