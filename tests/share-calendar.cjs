// Offline UI wrapper. Run from repository root with Node 18+.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const read = file => require('node:fs').readFileSync(file, 'utf8');
const app = read('app.js');
function section(start, end) {
  const i = app.indexOf(start), j = end ? app.indexOf(end, i) : app.length;
  assert(i >= 0 && j > i, start);
  return app.slice(i, j);
}
function element() {
  return { children: [], classList: { add(){}, remove(){}, toggle(){} },
    set innerHTML(v){ this.children = []; },
    addEventListener(type, fn){ this[type] = fn; },
    appendChild(child){ this.children.push(child); }, querySelectorAll(){ return []; } };
}
const noop = () => {};
const parts = () => ['introit','communion'].map(part => ({part, label:part, entry:{part}}));
function boot(href, saved) {
  const ui = { URL, URLSearchParams, location:new URL(href), saved,
    history:{replaceState(a,b,u){ ui.location = new URL(u); }},
    localStorage:{getItem(){ return ui.saved; },setItem(k,v){ ui.saved = v; }},
    document:{createElement:element,body:element()}, navigator:{clipboard:{
      async writeText(url){ ui.copy = url; }}}, clearTimeout:noop,setTimeout:noop,
    resetPlayback:noop,renderDayCard(day){ ui.day = day; }, renderEntry(e){ ui.part = e.part; },
    renderOrations:noop,pickOrations:()=>({}),partsForDay:parts,modeToggle:null,
    todayIso:()=> '2027-01-03', isCommonKey:Boolean,isOrdinaryKey:Boolean,isVotiveKey:Boolean,
    showCommon:noop, showVotive:noop,showOrdinary:noop };
  for (const name of ('calendarVersion dateInput shareBtn shareNote massOptions propersTabs dayTitle dayDate '+
    'commonsPicker commonsSelect ordinaryPicker ordinarySelect votivePicker votiveSelect printView dayCard jumpSection').split(' '))
    ui[name] = element();
  ui.window = ui;
  vm.createContext(ui);
  for (const file of ['calendar.js','calendar-1962.js']) vm.runInContext(read(file),ui);
  vm.runInContext([
    'let currentPart, currentParts = [], printContext, INTROITS, PROPERS, ORATIONS;',
    section('function renderProperTabs','/* ---- Tempo control'),
    section('const BROWSE_MODES =','// Builds the paper-like preview'),
    section('function buildShareUrl()', 'applyTempo(readTempo());'),
    'selectVersion(readVersion(), true);',section('const initialParams =')
  ].join('\n'),ui);
  return ui;
}
const root = 'https://example.invalid/chant/';
const dates = [
  ['01-03','The Epiphany of the Lord','The Most Holy Name of Jesus'],
  ['01-06','Wednesday after Epiphany','The Epiphany of the Lord'],
  ['05-06','Thursday of the 6th Week of Easter','The Ascension of the Lord'],
  ['05-09','The Ascension of the Lord','Sunday after the Ascension']
];
(async () => {
  for (const [md,modern,old] of dates) for (const cal of ['modern','1962']) {
    const opposite = cal === 'modern' ? '1962' : 'modern';
    const date = '2027-'+md, title = cal === 'modern' ? modern : old;
    const ui = boot(root+'?date='+date+'&cal='+cal+'&view=test#top',opposite);
    assert.equal(ui.day.title,title);
    ui.propersTabs.children[1].click();
    await ui.shareBtn.click();
    assert.equal(ui.location.searchParams.get('view'),'test');
    for (const link of [ui.copy,ui.location.href]) {
      assert.equal(new URL(link).searchParams.get('cal'),cal);
      assert.equal(new URL(link).hash,'#top');
      const recipient = boot(link,opposite);
      assert.equal(recipient.day.date,date);
      assert.equal(recipient.day.title,title);
      assert.equal(recipient.part,'communion');
      recipient.show('2027-01-10');
      assert.equal(recipient.part,'introit');
      assert.equal(recipient.location.searchParams.get('part'),'introit');
    }
    console.log(date,cal,title,'OK');
  }
  for (const pref of ['modern','1962',null]) {
    const ui = boot(root,pref);
    assert.equal(ui.day.title,dates[0][pref === '1962'?2:1]);
    ui.calendarVersion.click({target:{closest:()=>({dataset:{version:'modern'}})}});
    assert.equal(ui.location.searchParams.get('cal'),'modern');
    ui.show('2027-05-09');
    await ui.shareBtn.click();
    assert.equal(boot(ui.copy,'1962').day.title,dates[3][1]);
  }
  for (const param of ['common','votive','ordinary']) {
    const ui = boot(root+'?'+param+'=mock&date=2027-01-03&cal=modern','1962');
    await ui.shareBtn.click();
    const q = new URL(ui.copy).searchParams;
    assert.equal(q.get(param),'mock');
    assert.equal(q.get('cal'),'modern');
    assert(!q.has('date'));
  }
  assert.equal(boot(root+'?part=missing','modern').part,'introit');
  console.log('Preferences, toggle, date change, browse parameters and fallback OK');
})().catch(e => { console.error(e); process.exitCode = 1; });
