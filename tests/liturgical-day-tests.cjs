'use strict';

// Checks the title, color, chants and fallback note of days in both calendars that
// issue #17 reported wrong. "AAS" is Acta Apostolicae Sedis 52 (1960), which holds the
// 1960 rubrics; Missal pages are those of the 1962 Missale Romanum.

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
const resolve = (calendar, date) => apps[calendar].window.RESOLVE_DAY(date);
const partsOn = (calendar, date) => Array.from(apps[calendar].partsForDay(resolve(calendar, date)));
const titlesOn = (calendar, date) => partsOn(calendar, date).map((p) => p.entry.title);
const noteOn = (calendar, date) => partsOn(calendar, date)[0].from;
const prayersOn = (date) => apps['1962'].pickOrations(resolve('1962', date));

function* dates(firstYear, lastYear) {
  for (let t = Date.UTC(firstYear, 0, 1); t < Date.UTC(lastYear + 1, 0, 1); t += 86400000) {
    yield new Date(t).toISOString().slice(0, 10);
  }
}

// Missal p. 332; AAS pp. 712-713, no. 29.
test('1962 weekdays from the Ascension to Pentecost repeat the Ascension Mass', () => {
  const titles = {
    '2026-05-15': 'Friday after the Ascension',
    '2026-05-18': 'Monday after the Sunday after the Ascension',
    '2026-05-21': 'Thursday after the Sunday after the Ascension',
    '2026-05-22': 'Friday after the Sunday after the Ascension',
  };
  for (const [date, title] of Object.entries(titles)) {
    assert.equal(resolve('1962', date).title, title);
    assert.equal(titlesOn('1962', date)[0], 'Viri Galilaei', date);
    assert.equal(noteOn('1962', date), 'The Ascension of the Lord', date);
    assert.equal(prayersOn(date).entry, prayersOn('2026-05-14').entry, date);
  }
  // The days around them keep their own Masses.
  assert.equal(resolve('1962', '2026-05-13').sundayKey, 'easter-vocem');
  assert.equal(resolve('1962', '2026-05-17').dayKey, 'sunday-after-ascension');
  assert.equal(resolve('1962', '2026-05-23').title, 'The Vigil of Pentecost');
});

// Missal pp. 35-36; AAS p. 617, no. 119, and p. 710, nos. 23-24.
test('1962 weekdays after the Epiphany sing its Mass, then the First Sunday\'s', () => {
  const firstSunday = ['In excelso throno', 'Benedictus Dominus Deus Israel', 'Jubilate Deo omnis terra',
    'Jubilate Deo omnis terra', 'Fili quid fecisti'];
  assert.equal(resolve('1962', '2027-01-07').title, 'Thursday after Epiphany');
  assert.deepEqual(titlesOn('1962', '2027-01-07'), titlesOn('1962', '2027-01-06'));
  assert.equal(noteOn('1962', '2027-01-07'), 'The Epiphany of the Lord');
  assert.equal(resolve('1962', '2027-01-11').title, 'Monday of the First Week after Epiphany');
  for (const date of ['2027-01-11', '2027-01-12', '2027-01-15']) {
    assert.deepEqual(titlesOn('1962', date), firstSunday, date);
    assert.equal(noteOn('1962', date), 'First Sunday after Epiphany', date);
    assert.match(prayersOn(date).entry.collect.latin, /^Vota, quǽsumus/, date);
  }
  assert.equal(titlesOn('1962', '2027-01-18')[0], 'Omnis terra');
});

test('1962 is white from the Epiphany through January 13, then green', () => {
  for (const date of dates(2024, 2040)) {
    const day = resolve('1962', date);
    const [, month, dayOfMonth] = date.split('-').map(Number);
    if (month !== 1 || dayOfMonth < 6 || dayOfMonth > 17) continue;
    if (dayOfMonth <= 13) assert.equal(day.color, 'white', date);
    else if (day.rank === 'Feria') assert.equal(day.color, 'green', date);
  }
});

// Missal p. 37: the Epiphany's chants, with prayers of the day's own.
test('January 13 commemorates the Baptism of the Lord in 1962', () => {
  assert.match(resolve('1962', '2027-01-13').title, /Baptism/);
  assert.deepEqual(titlesOn('1962', '2027-01-13'), titlesOn('1962', '2027-01-06'));
  assert.match(prayersOn('2027-01-13').entry.collect.latin, /^Deus, cujus Unigénitus/);
  assert.equal(resolve('1962', '2030-01-13').dayKey, 'holy-family'); // a Sunday
});

// GregoBase gives each record its page in the 1961 Graduale Romanum, here pp. 64-66.
test('the First Sunday after Epiphany shows the Latin under its notes', () => {
  const { INTROITS_1962, PROPERS_1962 } = apps['1962'].window;
  const letters = (text) => text.normalize('NFD').toLowerCase().replace(/æ/g, 'ae').replace(/[^a-z]/g, '');
  const sung = (gabc) => letters(gabc.replace(/\([^)]*\)/g, '').replace(/\bij\./g, ''));
  const introit = INTROITS_1962['epiph-1'];
  const { gradual, alleluia, offertory, communion } = PROPERS_1962['epiph-1'];
  for (const [entry, id] of [[introit, 20], [gradual, 553], [alleluia, 802], [offertory, 718], [communion, 705]]) {
    assert.equal(entry.source, `Graduale Romanum (GregoBase #${id})`);
    assert.equal(letters(entry.latin), sung(entry.gabc), entry.title);
  }
  assert.ok(introit.fullGabc.startsWith(introit.gabc));
  assert.equal(sung(introit.fullGabc.slice(introit.gabc.length)), 'ps' + letters(introit.verse.latin) + 'gloriapatrieuouae');
});

// AAS p. 618, no. 124, and p. 709, no. 21 (Holy Innocents); General Instruction, 346b.
test('every martyr is red in both calendars', () => {
  for (const calendar of ['modern', '1962']) {
    const wrong = [];
    for (const date of dates(2024, 2034)) {
      const { title, color } = resolve(calendar, date);
      if (/Martyr/.test(title) && color !== 'red') wrong.push([date, title, color]);
    }
    assert.deepEqual(wrong, [], calendar);
  }
  assert.equal(resolve('1962', '2026-12-28').color, 'red');
  assert.equal(resolve('modern', '2027-11-22').color, 'red');
});

// GCatholic's 1962 calendars commemorate St. Sylvester on Tuesday, December 31, 2024,
// and not on Sunday, December 31, 2028:
// https://gcatholic.org/calendar/2024/Extraordinary-en (and 2028)
test('1962 December 31 keeps the octave Mass and commemorates St. Sylvester, except on a Sunday', () => {
  for (const date of dates(2024, 2040)) {
    const day = resolve('1962', date);
    if (!date.endsWith('-12-31') || day.isSunday) {
      assert.equal(day.commemoration, undefined, date);
      continue;
    }
    assert.equal(day.commemoration, 'Commemoration of St. Sylvester I, Pope and Confessor', date);
    assert.equal(day.sundayKey, 'puer-natus', date);
    assert.deepEqual(titlesOn('1962', date), titlesOn('1962', '2026-12-25'), date);
    assert.equal(prayersOn(date).entry, prayersOn('2026-12-25').entry, date);
  }
  assert.equal(resolve('1962', '2028-12-31').dayKey, 'sunday-octave-nativity');
});

// AAS p. 707, no. 8f.
test('St. Anacletus is not in the 1962 calendar', () => {
  assert.equal(resolve('1962', '2027-07-13').rank, 'Feria');
});

// AAS p. 620, no. 131; General Instruction, 346f.
test('only Gaudete and Laetare Sundays are rose', () => {
  for (const calendar of ['modern', '1962']) {
    const rose = new Set();
    for (const date of dates(2024, 2034)) {
      const day = resolve(calendar, date);
      if (day.color === 'rose') rose.add(`${day.dayKey} ${day.isSunday}`);
    }
    assert.deepEqual([...rose].sort(), ['gaudete true', 'laetare true'], calendar);
    assert.equal(resolve(calendar, '2026-12-16').color, calendar === 'modern' ? 'violet' : 'red'); // St. Eusebius in 1962
    assert.equal(resolve(calendar, '2027-03-09').color, 'violet');
  }
});

// Missal p. 320; Graduale Romanum 1974, preface, II, no. 5.
test('Eastertide shows a Gradual only in Easter week', () => {
  for (const calendar of ['modern', '1962']) {
    const wrong = [];
    for (const date of dates(2024, 2034)) {
      const day = resolve(calendar, date);
      if (day.season !== 'easter' || day.dayKey === 'nos-autem') continue;
      const has = partsOn(calendar, date).some((p) => p.part === 'gradual');
      const easter = (day.dayKey || day.sundayKey) === 'resurrexi';
      if (has !== easter) wrong.push(date);
    }
    assert.deepEqual(wrong, [], calendar);
    // Holy Thursday, before Easter, keeps its Gradual.
    assert.ok(partsOn(calendar, '2027-03-25').some((p) => p.part === 'gradual'));
  }
});

test('a day without its own chants never borrows those of a saint', () => {
  assert.ok(!titlesOn('modern', '2027-01-15').includes('Justus ut palma'));
  assert.deepEqual(titlesOn('modern', '2030-03-09')[0], 'Misereris omnium'); // the day after St. John of God
  assert.equal(titlesOn('1962', '2027-05-28')[0], 'Benedicta sit');
  for (const calendar of ['modern', '1962']) {
    const wrong = [];
    for (const date of dates(2024, 2034)) {
      if (partsOn(calendar, date).some((p) => /\b(Sts?\.|Assumption)/.test(p.from || ''))) wrong.push(date);
    }
    assert.deepEqual(wrong, [], calendar);
  }
});

test('the fallback note names the Sunday whose chants are shown', () => {
  assert.equal(noteOn('modern', '2026-06-01'), '9th Sunday in Ordinary Time');
  assert.equal(noteOn('modern', '2026-12-29'), 'The Nativity of the Lord');
  assert.equal(noteOn('1962', '2026-12-29'), 'The Nativity of the Lord');
  assert.equal(prayersOn('2026-12-29').from, 'The Nativity of the Lord');
  // Whenever a key is a day's own, weekdays that borrow it must give that day's title.
  // epiph-3 stands for four Sundays, and pent-23 for two.
  for (const calendar of ['modern', '1962']) {
    const own = {}, named = {};
    for (const date of dates(2024, 2034)) {
      const { dayKey, sundayKey, sundayTitle, title, isSunday } = resolve(calendar, date);
      if (dayKey) (own[dayKey] ??= new Set()).add(title);
      if (sundayKey && !isSunday) (named[sundayKey] ??= new Set()).add(sundayTitle);
    }
    for (const [key, titles] of Object.entries(named)) {
      for (const title of titles) {
        assert.ok(title, `${calendar} ${key}`);
        if (own[key]) assert.ok(own[key].has(title), `${calendar} ${key}: ${title}`);
      }
    }
  }
});

// Universal Norms on the Liturgical Year and the Calendar, no. 5.
test('only Solemnities and Feasts of the Lord replace an Ordinary Time Sunday', () => {
  const sundays = {
    '2027-07-25': '17th Sunday in Ordinary Time', // St. James
    '2029-11-18': '33rd Sunday in Ordinary Time', // Dedication of the Basilicas
    '2030-06-23': 'The Most Holy Body and Blood of Christ (Corpus Christi)',
    '2026-06-28': '13th Sunday in Ordinary Time', // vigil of Sts. Peter and Paul
  };
  for (const [date, title] of Object.entries(sundays)) assert.equal(resolve('modern', date).title, title, date);
  const replacing = new Set();
  for (const date of dates(1970, 2100)) {
    const day = resolve('modern', date);
    if (day.isSunday && day.fixedDate) replacing.add(day.dayKey);
  }
  assert.deepEqual([...replacing].sort(), ['all-saints', 'assumption', 'candlemas', 'dedication-lateran',
    'john-baptist', 'peter-paul', 'transfiguration', 'triumph-cross']);
  assert.equal(resolve('modern', '2028-07-25').title, 'St. James, Apostle'); // a Tuesday
});
