const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../core.js');
test('full title, item id, size and position are read from supplied selectors',()=>{
 const elements = new Map([[c.SELECTORS.item,{}],[c.SELECTORS.name,{getAttribute:()=> 'MHSKT_tram_tu_phap_hiep_hoa.txt'}],[c.SELECTORS.size,{textContent:'6.89 KB'}],[c.SELECTORS.download,{}]]);
 const row={id:'item_8573397636797',style:{top:'45px'},querySelector:s=>elements.get(s)};
 assert.deepEqual(c.readRow(row),{id:row.id,name:'MHSKT_tram_tu_phap_hiep_hoa.txt',size:'6.89 KB',top:45,available:true});
});
test('date or other rows ignored',()=>assert.equal(c.readRow({querySelector:()=>null}),null));
test('duplicates dedup by ID not filename',()=>{const m=new Map();c.mergeRows(m,[{id:'a',name:'a.pdf',top:2},{id:'b',name:'a.pdf',top:1}]);c.mergeRows(m,[{id:'a',name:'a.pdf',top:3}]);assert.equal(m.size,2);assert.deepEqual(c.ordered(m).map(x=>x.id),['b','a']);});
test('download matching on Windows and Linux, exact name and browser suffix',()=>{for(const p of ['/tmp/a+b.pdf','/tmp/a+b (1).pdf','C:\\Downloads\\a+b (12).pdf'])assert.ok(c.filenameMatches(p,'a+b.pdf'));for(const p of ['aab.pdf','a+b.pdf.exe','a+b2.pdf',''])assert.equal(c.filenameMatches(p,'a+b.pdf'),false);});
test('extensionless and Unicode filenames',()=>{assert.ok(c.filenameMatches('/tmp/file (2)','file'));assert.ok(c.filenameMatches('â.pdf','â.pdf'));});
test('an added extension can match an extensionless library name', () => {
  assert.ok(c.filenameMatchesAddedExtension('/tmp/Auth.zip', 'Auth'));
  assert.ok(c.filenameMatchesAddedExtension('C:\\Downloads\\Auth (1).zip', 'Auth'));
  assert.equal(c.filenameMatchesAddedExtension('/tmp/Auth-backup.zip', 'Auth'), false);
  assert.equal(c.filenameMatchesAddedExtension('/tmp/Auth.zip', 'Auth.txt'), false);
  assert.equal(c.filenameMatchesAddedExtension('/tmp/Auth.zip.exe', 'Auth'), false);
});
test('scroll step overlaps the previous viewport',()=>{assert.equal(c.scrollStep(500),350);assert.equal(c.scrollStep(0),1);});

test('visible file sizes handle Vietnamese and English labels', () => {
  assert.equal(c.sizeInBytes('1,50 MB'), 1572864);
  assert.equal(c.sizeInBytes('2.5 KB'), 2560);
  assert.equal(c.sizeInBytes('1,024 B'), 1024);
  assert.equal(c.sizeInBytes('1.024,5 KB'), 1049088);
  assert.equal(c.sizeInBytes('0 B'), 0);
  assert.equal(c.sizeInBytes(''), null);
});

test('file name lists preserve order and duplicates, handle suffixes and sum known sizes', () => {
  const files = [
    {name: '1-5.PDF', size: '782.323 MB'},
    {name: '1-6.backup.pdf', size: '0 B'},
    {name: '1-5.PDF', size: ''},
    {name: '.env', size: ''},
  ];
  assert.equal(c.extension(files[0].name), 'pdf');
  assert.equal(c.extension('.env'), '');
  assert.equal(c.extension('1-5.'), '');
  assert.equal(c.formatFileList(files, {includeExtension: false, layout: 'lines'}),
    '1-5\n1-6.backup\n1-5\n.env\n- 4 file, 782.323 MB, 2 file chưa rõ dung lượng\n');
  assert.equal(c.formatFileList([{name: '1-1.zip', size: '7.34 GB'}, {name: '1-4', size: '0 B'}],
    {includeExtension: true, layout: 'inline'}), '1-1.zip, 1-4\n- 2 file, 7.34 GB\n');
  assert.equal(c.formatFileList([files[3]], {includeExtension: false, layout: 'lines'}),
    '.env\n- 1 file, 1 file chưa rõ dung lượng\n');
});

test('download totals distinguish errors, active transfers and unstarted files', () => {
  assert.deepEqual(c.summarize([
    {state: 'complete', bytesReceived: 120}, {state: 'in_progress', bytesReceived: 10}, {state: 'waiting'},
    {state: 'unconfirmed'}, {state: 'unavailable'}, {state: 'interrupted'}, {state: 'canceled'},
    {state: 'queued'}, {state: 'not_started'},
  ]), {selected: 9, complete: 1, failed: 4, active: 2, pending: 1, notStarted: 1, receivedBytes: 130});
});
