'use strict';

// Checks which of the Alleluia and the Tract app.js offers on days that borrow their
// chants from a nearby Sunday or feast. A Mass sings one or the other, never both.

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
  const context = createContext({
    window: { matchMedia: () => pageStub(), addEventListener() {}, ChantPlayback: pageStub(), ChantRender: pageStub() },
    Date, URL, URLSearchParams, setTimeout, clearTimeout, console,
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

const apps = { modern: loadApp('modern'), 1962: loadApp('1962') };

// The Alleluia and Tract tabs a date offers, as "part: title".
function verses(calendar, date) {
  const app = apps[calendar];
  return Array.from(app.partsForDay(app.window.RESOLVE_DAY(date)))
    .filter((p) => p.part === 'alleluia' || p.part === 'tract')
    .map((p) => `${p.part}: ${p.entry.title}`);
}

test('each copy of the app runs its own calendar', () => {
  for (const calendar of ['modern', '1962']) {
    const { window } = apps[calendar];
    assert.equal(window.RESOLVE_DAY, window[`RESOLVE_DAY_${calendar.toUpperCase()}`]);
  }
});

test('a Lent weekday after a saint shows only the Tract of its Sunday', () => {
  assert.deepEqual(verses('1962', '2027-02-17'), ['tract: Qui habitat']);
  assert.deepEqual(verses('modern', '2024-03-05'), ['tract: Ad te levavi oculos meos']);
});

test('a weekday after All Souls shows only the Alleluia, not the Requiem Tract', () => {
  assert.deepEqual(verses('1962', '2024-11-04'), ['alleluia: Dominus regnavit exsultet']);
  assert.deepEqual(verses('modern', '2024-11-04'), ['alleluia: Verbo Domini']);
});

test('All Souls and Holy Thursday keep their own Tract', () => {
  for (const calendar of ['modern', '1962']) {
    assert.deepEqual(verses(calendar, '2026-11-02'), ['tract: Absolve Domine']);
    assert.deepEqual(verses(calendar, '2027-03-25'), ['tract: Ab ortu solis']);
  }
});

test('no day from 2024 to 2032 shows both', () => {
  for (const calendar of ['modern', '1962']) {
    const both = [];
    for (let t = Date.UTC(2024, 0, 1); t < Date.UTC(2033, 0, 1); t += 86400000) {
      const date = new Date(t).toISOString().slice(0, 10);
      if (verses(calendar, date).length > 1) both.push(date);
    }
    assert.deepEqual(both, [], calendar);
  }
});

test("a saint's Mass sings its Tract in Lent and its Alleluia after Easter", () => {
  assert.deepEqual(verses('1962', '2026-02-24'), ['tract: Desiderium animae ejus']);
  assert.deepEqual(verses('1962', '2026-03-17'), ['tract: Beatus vir qui timet']);
  assert.deepEqual(verses('1962', '2025-02-10'), ['alleluia: Adducentur Regi virgines']);
  for (const calendar of ['modern', '1962']) {
    assert.deepEqual(verses(calendar, '2026-03-19'), ['tract: Beatus vir qui timet']);
    assert.deepEqual(verses(calendar, '2026-03-25'), ['tract: Audi filia et vide']);
  }
});

test('no day in Lent from 2024 to 2040 shows an Alleluia', () => {
  for (const calendar of ['modern', '1962']) {
    const wrong = [];
    for (let t = Date.UTC(2024, 0, 1); t < Date.UTC(2041, 0, 1); t += 86400000) {
      const date = new Date(t).toISOString().slice(0, 10);
      if (apps[calendar].window.RESOLVE_DAY(date).season !== 'lent') continue;
      if (verses(calendar, date).some((v) => v.startsWith('alleluia'))) wrong.push(date);
    }
    assert.deepEqual(wrong, [], calendar);
  }
});

test('St. Agatha has her own Mass in both calendars', () => {
  const chants = (calendar, date) => {
    const app = apps[calendar];
    return Array.from(app.partsForDay(app.window.RESOLVE_DAY(date))).map((p) => p.entry.title);
  };
  const upToOffertory = (verse) => ['Gaudeamus ... Agathae', 'Adjuvabit eam', verse, 'Afferentur post eam'];
  assert.deepEqual(chants('modern', '2026-02-05'), [...upToOffertory('Loquebar Domine'), 'Feci judicium']);
  assert.deepEqual(chants('1962', '2025-02-05'), [...upToOffertory('Loquebar Domine'), 'Qui me dignatus est']);
  assert.deepEqual(chants('1962', '2026-02-05'), [...upToOffertory('Qui seminant in lacrimis'), 'Qui me dignatus est']);
});

test('1962 saints sing the Commons that the 1961 Graduale assigns them', () => {
  const app = apps['1962'];
  // Graduale Romanum 1961, page of each saint's day; the Introit names the Mass.
  const masses = {
    'Si diligis me': '01-16 03-12 04-17 05-30 06-20 07-11 08-26 10-14 10-26 11-12 12-11',
    'Dilexisti justitiam': '02-10 04-30 05-29 06-01 06-19 07-29 08-12 08-30 10-15 11-16',
    'Justus ut palma': '01-28 04-02 07-19 08-23 09-10 10-19 11-13 11-20',
    'Sacerdotes Dei': '01-26 02-03 12-16',
    'Statuit ei Dominus': '01-24 02-18',
    'In virtute tua': '02-14',
    'Intret in conspectu': '01-22',
    'Salus autem justorum': '09-11 09-19',
    'Dicit Dominus: Sermones mei': '11-23',
  };
  const wrong = [];
  for (const [introit, days] of Object.entries(masses)) {
    for (const day of days.split(' ')) {
      // Take the first year in which the feast is not displaced, e.g. by a Sunday.
      const seen = [];
      for (let year = 2025; year <= 2036; year += 1) {
        const resolved = app.window.RESOLVE_DAY(`${year}-${day}`);
        if (!/^St/.test(resolved.title)) continue;
        const parts = Array.from(app.partsForDay(resolved));
        seen.push(parts[0].entry.title);
        // Eastertide has no Gradual, so St. Anicetus (April 17) can have four chants.
        assert.equal(parts.length, resolved.season === 'easter' ? 4 : 5, `${year}-${day}`);
      }
      if (!seen.length || seen.some((title) => title !== introit)) wrong.push([day, introit, seen[0]]);
    }
  }
  assert.deepEqual(wrong, []);
});

test('St. Gregory the Great sings the Tract for popes in Lent', () => {
  const app = apps['1962'];
  const titles = Array.from(app.partsForDay(app.window.RESOLVE_DAY('2027-03-12'))).map((p) => p.entry.title);
  assert.ok(titles.includes('Annuntiavi justitiam tuam'), titles.join(', '));
});

test('Cecilia, Martin of Tours and Lucy have their own chants in 1962', () => {
  const app = apps['1962'];
  const titles = (date) => Array.from(app.partsForDay(app.window.RESOLVE_DAY(date))).map((p) => p.entry.title);
  assert.deepEqual(titles('2027-11-22'), ['Loquebar de testimoniis', 'Audi filia',
    'Quinque prudentes virgines', 'Afferentur post eam', 'Confundantur superbi']);
  assert.deepEqual(titles('2027-11-11'), ['Statuit ei Dominus', 'Ecce sacerdos magnus',
    'Beatus vir sanctus Martinus', 'Veritas mea', 'Beatus servus']);
  assert.deepEqual(titles('2027-12-13'), ['Dilexisti justitiam', 'Dilexisti justitiam',
    'Diffusa est gratia', 'Afferentur post eam', 'Principes persecuti sunt me']);
});

test('every martyr of the 1962 calendar is red', () => {
  const app = apps['1962'];
  const wrong = [];
  for (let day = Date.UTC(2025, 0, 1); day < Date.UTC(2032, 0, 1); day += 86400000) {
    const date = new Date(day).toISOString().slice(0, 10);
    const { title, color } = app.window.RESOLVE_DAY(date);
    if (/Martyr/.test(title) && color !== 'red') wrong.push([date, title, color]);
  }
  assert.deepEqual(wrong, []);
});

test('St. Scholastica sings Dilexisti in the modern calendar', () => {
  const app = apps.modern;
  const titles = Array.from(app.partsForDay(app.window.RESOLVE_DAY('2026-02-10'))).map((p) => p.entry.title);
  assert.deepEqual(titles, ['Dilexisti justitiam', 'Specie tua', 'Adducentur Regi virgines', 'Filiae regum', 'Quinque prudentes']);
});
