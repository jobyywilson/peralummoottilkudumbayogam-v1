const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { Subject } = require('rxjs');

const exportsForComponent = {};
const compiled = ts.transpileModule(fs.readFileSync('src/app/member-details/member-details.component.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, experimentalDecorators: true }
}).outputText;
new Function('exports', 'require', compiled)(exportsForComponent,
  name => name.startsWith('rxjs') ? require(name) : { Component: () => target => target });

function setup() {
  const params = new Subject();
  const requests = new Map();
  const navigation = [];
  const component = new exportsForComponent.MemberDetailsComponent({
    doGet(url) {
      const response = new Subject();
      requests.set(url, response);
      return response;
    }
  }, { decryptAndParse: data => data }, { getUserPhotoByUserId: id => `${id}.png` },
  { paramMap: params }, { navigate: route => navigation.push(route) });
  component.ngOnInit();
  return {
    component, requests, navigation,
    select: id => params.next({ get: () => id }),
    respond(url, data) { requests.get(url).next({ data }); requests.get(url).complete(); }
  };
}

test('member list handles missing names and IDs and finishes loading', () => {
  const app = setup();
  app.respond('/.netlify/functions/users', [
    { nodeid: 'B', name: null }, { nodeid: 'A', name: ' Anna ' },
    null, { name: 'Missing ID' }, { nodeId: 'C' }
  ]);
  assert.equal(app.component.listLoading, false);
  assert.equal(app.component.listError, '');
  assert.equal(app.component.members.length, 3);
  assert.equal(app.component.members[0].name, 'Anna');
  assert.equal(app.component.members[1].name, 'Unnamed member');
  assert.equal(app.component.members[2].searchLabel, 'Unnamed member C');
  app.component.ngOnDestroy();
});

test('invalid list responses stop loading and display an error', () => {
  const app = setup();
  app.respond('/.netlify/functions/users', null);
  assert.equal(app.component.listLoading, false);
  assert.match(app.component.listError, /Unable to load/);
  app.component.ngOnDestroy();
});

test('search ranks names starting with the query before other matches', () => {
  const app = setup();
  app.respond('/.netlify/functions/users', [
    { nodeid: 'A', name: 'Aaren Angel Siby' }, { nodeid: 'B', name: 'Siby Wilson' },
    { nodeid: 'C', name: 'Siby Thomas' }, { nodeid: 'D', name: 'Aiden Siby Mathews' }
  ]);
  app.component.onMemberSearch(' SIBY ');
  assert.deepEqual(app.component.members.map(person => person.name),
    ['Siby Thomas', 'Siby Wilson', 'Aaren Angel Siby', 'Aiden Siby Mathews']);
  app.component.onMemberSearch('');
  assert.equal(app.component.members[0].name, 'Aaren Angel Siby');
  app.component.ngOnDestroy();
});

test('photo navigation respects the selected image and first/last boundaries', () => {
  const app = setup();
  const dialog = { showModal() {} };
  app.component.galleryImages = [{ big: 'one.jpg' }, { big: 'two.jpg' }, { big: 'three.jpg' }];
  app.component.openPhoto('two.jpg', dialog);
  assert.equal(app.component.activePhotoIndex, 1);
  app.component.movePhoto(1);
  assert.equal(app.component.activePhoto, 'three.jpg');
  app.component.movePhoto(1);
  assert.equal(app.component.activePhotoIndex, 2);
  let prevented = false;
  app.component.onPhotoKeydown({ key: 'ArrowLeft', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(app.component.activePhoto, 'two.jpg');
  app.component.movePhoto(-1);
  app.component.movePhoto(-1);
  assert.equal(app.component.activePhoto, 'one.jpg');
  app.component.openPhoto('portrait.jpg', dialog);
  assert.equal(app.component.popupPhotos.length, 4);
  app.component.movePhoto(1);
  assert.equal(app.component.activePhoto, 'one.jpg');
  app.component.ngOnDestroy();
});

test('office positions paginate in groups of five and reset for another member', () => {
  const app = setup();
  app.component.officeInfo = Array.from({ length: 12 }, (_, index) => ({ key: `Position ${index}` }));
  assert.equal(app.component.officePageCount, 3);
  assert.equal(app.component.visibleOfficePositions.length, 5);
  app.component.changeOfficePage(1);
  assert.equal(app.component.visibleOfficePositions[0].key, 'Position 5');
  app.component.changeOfficePage(1);
  assert.equal(app.component.visibleOfficePositions.length, 2);
  app.component.changeOfficePage(1);
  assert.equal(app.component.officePage, 3);
  app.component.changeOfficePage(-1);
  assert.equal(app.component.officePage, 2);
  app.select('B');
  assert.equal(app.component.officePage, 1);
  assert.equal(app.component.visibleOfficePositions.length, 0);
  app.component.ngOnDestroy();
});

test('loads a direct spouse profile and preserves all additional details', () => {
  const app = setup();
  app.select('AS2');
  app.respond('/.netlify/functions/users/AS2', [{ nodeId: 'AS2', name: 'Anna', nickname: 'Ann', title: 'Dr' }]);
  app.respond('/.netlify/functions/officeBearers?memberId=AS2', [{ postion: 'President', year: '2026' }]);
  app.respond('/.netlify/functions/relationship?memberId=AS2', [{ spouse: { name: 'Alex', nodeId: 'A' } }]);
  app.respond('/.netlify/functions/taggedPhotos?memberId=AS2', [{ photos: { big_photo_end_url: 'big.jpg', medium_photo_end_url: 'medium.jpg', small_photo_end_url: 'small.jpg' } }]);
  assert.equal(app.component.member.memberName, 'Dr. Anna (Ann)');
  assert.equal(app.component.member.spouses[0].link, 'A');
  assert.equal(app.component.officeInfo[0].key, 'President');
  assert.match(app.component.galleryImages[0].big, /big.jpg$/);
  app.component.openMember('A');
  assert.equal(app.navigation[0].join('/'), '/members/A');
  app.component.ngOnDestroy();
});

test('switching members cancels pending profile and additional requests', () => {
  const app = setup();
  app.select('A');
  app.respond('/.netlify/functions/users/A', [{ nodeId: 'A', name: 'Alex' }]);
  const oldRelationships = app.requests.get('/.netlify/functions/relationship?memberId=A');
  app.select('B');
  assert.equal(oldRelationships.observers.length, 0);
  assert.equal(app.component.member, null);
  app.respond('/.netlify/functions/users/B', [{ nodeId: 'B', name: 'Beth' }]);
  oldRelationships.next({ data: [{ spouse: { nodeId: 'AS', name: 'Anna' } }] });
  assert.equal(app.component.member.nodeId, 'B');
  assert.equal(app.component.member.spouses, undefined);
  app.component.ngOnDestroy();
  assert.equal(app.requests.get('/.netlify/functions/relationship?memberId=B').observers.length, 0);
});

test('missing records and failed optional sections remain usable', () => {
  const app = setup();
  app.select('missing');
  app.respond('/.netlify/functions/users/missing', []);
  assert.match(app.component.error, /not found/);
  assert.equal(app.component.loading, false);
  app.select('B');
  app.respond('/.netlify/functions/users/B', [{ nodeId: 'B', name: 'Beth' }]);
  app.requests.get('/.netlify/functions/officeBearers?memberId=B').error(new Error('offline'));
  app.respond('/.netlify/functions/relationship?memberId=B', [{ spouse: { nodeId: 'C', name: 'Chris' } }]);
  app.respond('/.netlify/functions/taggedPhotos?memberId=B', []);
  assert.equal(app.component.member.spouses[0].link, 'C');
  assert.match(app.component.extrasError, /could not be loaded/);
  app.component.ngOnDestroy();
});


test('sakha filters reset pagination and remain independent of search ranking', () => {
  const app = setup();
  const records = Array.from({ length: 14 }, (_, index) => ({ nodeid: `3A-${index + 1}`, name: `Anna ${String(index).padStart(2, '0')}` }));
  records.push({ nodeid: '3B-1', name: 'Benjamin' });
  app.respond('/.netlify/functions/users', records);
  assert.equal(app.component.visibleDirectory.length, 12);
  app.component.changeDirectoryPage(-1);
  assert.equal(app.component.directoryPage, 1);
  app.component.changeDirectoryPage(1);
  assert.equal(app.component.visibleDirectory.length, 3);
  app.component.changeDirectoryPage(1);
  assert.equal(app.component.directoryPage, 2);
  app.component.filterDirectory('B');
  assert.equal(app.component.directoryPage, 1);
  assert.equal(app.component.visibleDirectory[0].name, 'Benjamin');
  app.component.onMemberSearch('Benjamin');
  app.component.filterDirectory('All');
  assert.equal(app.component.visibleDirectory[0].name, 'Anna 00');
  app.component.filterDirectory('H');
  assert.equal(app.component.visibleDirectory.length, 0);
  assert.equal(app.component.directoryPageCount, 0);
  app.component.ngOnDestroy();
});

test('all eight sakhas use member ID codes rather than first names, including lowercase IDs', () => {
  const app = setup();
  const codes = 'ABCDEFGH'.split('');
  app.respond('/.netlify/functions/users', [
    ...codes.map(code => ({ nodeid: `10${code}-1.2.1`, name: `Anna ${code}` })),
    { nodeid: '9b-2.1', name: 'Zachary' },
    { nodeid: '1X', name: 'Shared ancestor' }
  ]);
  assert.equal(app.component.sakhas.length, 9);
  assert.equal(app.component.sakhaCount('All'), 10);
  for (const code of codes) {
    app.component.filterDirectory(code);
    assert.ok(app.component.filteredDirectory.every(person => person.sakhaCode === code));
    assert.equal(app.component.filteredDirectory.length, code === 'B' ? 2 : 1);
    assert.equal(app.component.sakhaCount(code), code === 'B' ? 2 : 1);
  }
  assert.equal(app.component.getSakhaCode('2A'), 'A');
  assert.equal(app.component.getSakhaCode('10CS2'), 'C');
  assert.equal(app.component.getSakhaCode('10C-1.2S1'), 'C');
  assert.equal(app.component.getSakhaCode('1X'), '');
  assert.equal(app.component.getSakhaCode('ABC'), '');
  app.component.filterDirectory('All');
  assert.ok(app.component.filteredDirectory.some(person => person.nodeId === '1X'));
  app.component.ngOnDestroy();
});
