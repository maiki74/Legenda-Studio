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
  assert.equal(vm.runInContext('typeof LegendaStudioCEP', host), 'undefined');
  assert.equal(await bridge.checkHost(), true);
  assert.equal(vm.runInContext('typeof LegendaStudioCEP', host), 'object');
  assert.equal((await window.LegendaCEP.call('ping')).version, '0.4.0');
  await assert.rejects(bridge.captureSelection(), /Open a project and a sequence/);
  const storage = window.LegendaRequire('uxp').storage.localFileSystem;
  assert.equal((await storage.getFileForOpening()).nativePath, 'C:\\test.json');
  assert.equal((await storage.getFileForSaving('test.json')).nativePath, 'C:\\saved.json');
  fail = true;
  await assert.rejects(bridge.checkHost(), /Premiere scripting bridge returned an error/);
  console.log('Panel bridge, dialogs and failure handling passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
