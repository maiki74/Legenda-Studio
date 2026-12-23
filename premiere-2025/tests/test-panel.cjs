const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const panel = path.resolve(__dirname, '..', 'panel');
const host = { app: { project: {} }, File: function (file) { this.file = file; } };
host.$ = { global: host, evalFile: file => vm.runInContext(fs.readFileSync(file.file, 'utf8'), host) };
vm.createContext(host);
vm.runInContext(fs.readFileSync(path.join(panel, 'bootstrap.jsx'), 'utf8'), host);
let fail = false;
const window = {
  require,
  __adobe_cep__: {
    getSystemPath: () => panel,
    evalScript: (code, callback) => {
      try { callback(fail ? 'EvalScript error.' : String(vm.runInContext(code, host))); }
      catch (_) { callback('EvalScript error.'); }
    }
  },
  cep: { fs: {
    showOpenDialogEx: () => ({ err: 0, data: ['C:\\test.json'] }),
    showSaveDialogEx: () => ({ err: 0, data: 'C:\\saved.json' })
  } }
};
const document = { getElementById: () => ({ addEventListener() {} }) };
vm.runInNewContext(fs.readFileSync(path.join(panel, 'adapter.js'), 'utf8'), {
  window, document, Promise, setTimeout, clearTimeout, JSON, Error
});
(async () => {
  const bridge = window.LegendaRequire('./premiere.js');
  assert.equal(vm.runInContext('typeof $.global.LegendaStudioCEP', host), 'undefined');
  assert.equal(await bridge.checkHost(), true);
  assert.equal(vm.runInContext('typeof $.global.LegendaStudioCEP', host), 'object');
  assert.equal((await window.LegendaCEP.call('ping')).version, '0.4.0');
  assert.equal((await window.LegendaCEP.call('ping')).revision, 2);
  await assert.rejects(bridge.captureSelection(), /Open a project and a sequence/);
  host.app.project = {documentID:'project', activeSequence:{sequenceID:'sequence',
    timebase:String(254016000000 / 24), getSettings:()=>({videoFrameWidth:1920,videoFrameHeight:1080}),
    getSelection:()=>[{projectItem:{getMediaPath:()=> 'C:\\Media\\Fala.mp4'},
      inPoint:{seconds:1},outPoint:{seconds:3},start:{seconds:4},end:{seconds:6}}]}};
  const selection = await bridge.captureSelection();
  assert.equal(selection.name, 'Fala.mp4');
  assert.equal(selection.fps, 24);
  host.LegendaStudioCEP = {dispatch:()=>'{"ok":true,"value":{"version":"0.4.0"}}'};
  assert.equal(await bridge.checkHost(), true);
  assert.equal((await window.LegendaCEP.call('ping')).revision, 2);
  const storage = window.LegendaRequire('uxp').storage.localFileSystem;
  assert.equal((await storage.getFileForOpening()).nativePath, 'C:\\test.json');
  assert.equal((await storage.getFileForSaving('test.json')).nativePath, 'C:\\saved.json');
  fail = true;
  await assert.rejects(bridge.checkHost(), /Premiere scripting bridge returned an error/);
  console.log('Panel bridge, dialogs and failure handling passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
