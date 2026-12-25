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
