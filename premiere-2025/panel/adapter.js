// javascript · adapter.js · CEP storage and serialized host channel · Windows · CEP 11+
(function(){
  'use strict';
  var adobe=window.__adobe_cep__;
  if(!adobe)throw new Error('Open this panel inside Adobe Premiere.');
  var nodeRequire=typeof window.require==='function' ? window.require : window.cep_node && window.cep_node.require;
  if(typeof nodeRequire!=='function')throw new Error('CEP Node.js is unavailable.');
  var nodeFs=nodeRequire('fs'),path=nodeRequire('path'),os=nodeRequire('os');
  var process=nodeRequire('process');
  var root=adobe.getSystemPath('extension');
  if(root.indexOf('file:')===0)root=nodeRequire('url').fileURLToPath(root);
  var lane=Promise.resolve();
  function quote(value){return JSON.stringify(value).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');}
  function call(method,payload){
    return new Promise(function(resolve,reject){
      lane=lane.catch(function(){}).then(function(){return new Promise(function(release){
        var settled=false;
        var timer=setTimeout(function(){settled=true;reject(new Error('Premiere is still running this action. The channel waits for its response before sending another command.'));},60000);
        var code='$.global.LegendaStudioCEP.dispatch('+quote(method)+','+quote(JSON.stringify(payload===undefined?null:payload))+')';
        try {
          adobe.evalScript(code,function(reply){
            clearTimeout(timer);
            setTimeout(function(){
              if(!settled){try {if(reply==='EvalScript error.')throw new Error('Premiere scripting bridge did not respond. Restart Premiere and check the panel again.');var result=JSON.parse(reply);if(!result.ok)throw new Error(result.error || 'Premiere error');resolve(result.value);}catch(error){reject(error);}}
              release();
            },0);
          });
        } catch(error){clearTimeout(timer);reject(error);release();}
      });});
    });
  }
  function safeChild(folder,name){
    if(typeof name!=='string' || path.basename(name)!==name)throw new Error('Invalid file name.');
    return path.join(folder,name);
  }
  function FileEntry(file){this.nativePath=file;}
  FileEntry.prototype.read=async function(){return nodeFs.promises.readFile(this.nativePath,'utf8');};
  FileEntry.prototype.write=async function(text){await nodeFs.promises.writeFile(this.nativePath,String(text),'utf8');};
  function FolderEntry(folder){this.nativePath=folder;}
  FolderEntry.prototype.getEntry=async function(name){var file=safeChild(this.nativePath,name);await nodeFs.promises.access(file);return new FileEntry(file);};
  FolderEntry.prototype.createFile=async function(name,options){
    var file=safeChild(this.nativePath,name);
    await nodeFs.promises.writeFile(file,'',{flag:options&&options.overwrite?'w':'wx'});return new FileEntry(file);
  };
  function engineRoot(){return path.join(process.env.LOCALAPPDATA || '', 'Legenda Studio','Engine-0.4.0-EN');}
  async function ensureEngine(){
    var folder=engineRoot(), python=path.join(folder,'.venv','Scripts','python.exe'), server=path.join(folder,'engine','server.py');
    if(!nodeFs.existsSync(python) || !nodeFs.existsSync(server))return false;
    var occupied=await new Promise(function(resolve){
      var socket=nodeRequire('net').connect({host:'127.0.0.1',port:47831}), done=false;
      function finish(value){if(done)return;done=true;socket.destroy();resolve(value);}
      socket.once('connect',function(){finish(true);});
      socket.once('error',function(){finish(false);});
      socket.setTimeout(1000,function(){finish(false);});
    });
    if(!occupied){
      await new Promise(function(resolve,reject){
        var child=nodeRequire('child_process').spawn(python,[server],{cwd:folder,windowsHide:true,detached:true,stdio:'ignore'});
        child.once('error',reject);
        child.once('spawn',function(){child.unref();resolve();});
      });
    }
    return true;
  }
  function hostEval(code){
    return new Promise(function(resolve,reject){
      var timer=setTimeout(function(){reject(new Error('Premiere did not respond to the scripting test.'));},8000);
      try {
        adobe.evalScript(code,function(value){
          clearTimeout(timer);
          if(value==='EvalScript error.')reject(new Error('Premiere scripting bridge returned an error.'));
          else resolve(value);
        });
      } catch(error){clearTimeout(timer);reject(error);}
    });
  }
  async function checkHost(){
    var appType=await hostEval('typeof app');
    if(appType!=='object')throw new Error('Premiere scripting is unavailable.');
    var type=await hostEval('typeof $.global.LegendaStudioCEP');
    var result=type==='object' ? await call('ping') : null;
    if(!result || result.version!=='0.4.0' || result.revision!==2){
      var file=path.join(root,'host.jsx').replace(/\\/g,'/');
      type=await hostEval('(function(){try{$.evalFile(new File('+quote(file)+'));return typeof $.global.LegendaStudioCEP;}catch(e){return "ERROR: "+e.toString()+" line "+e.line;}})()');
      if(type!=='object')throw new Error('Could not load the Premiere bridge. '+type);
      result=await call('ping');
    }
    if(!result || result.version!=='0.4.0' || result.revision!==2)throw new Error('The Premiere bridge version does not match.');
    return true;
  }
  function dialogResult(result){
    if(!result || result.err!==0)throw new Error('The file dialog could not be opened.');
    return result.data;
  }
  function openJson(){
    var files=dialogResult(window.cep.fs.showOpenDialogEx(false,false,'Choose a JSON file',os.homedir(),['json']));
    return files && files.length ? new FileEntry(files[0]) : null;
  }
  function saveFile(name,extension){
    var file=dialogResult(window.cep.fs.showSaveDialogEx('Save '+name,os.homedir(),[extension],name));
    return file ? new FileEntry(file) : null;
  }
  var storage={
    async getDataFolder(){var folder=path.join(os.homedir(),'AppData','Roaming','LegendaStudioCEP-EN');await nodeFs.promises.mkdir(folder,{recursive:true});return new FolderEntry(folder);},
    async getPluginFolder(){return new FolderEntry(root);},
    async getFileForOpening(){return openJson();},
    async getFileForSaving(name){return saveFile(name,'json');}
  };
  var bridge={
    checkHost:checkHost,
    async captureSelection(){await checkHost();return call('capture');},
    async apply(context,result,progress,target,recover){
      await checkHost();
      var stage=await call('prepare',{context:context,result:result,target:target,recover:recover});
      try {
        for(var start=0;start<result.clips.length;start+=12){
          await call('place',{id:stage.id,start:start,limit:12});
          progress('Adding captions '+Math.min(start+12,result.clips.length)+'/'+result.clips.length+'…');
        }
        var placed=await call('commit',{id:stage.id});progress('Captions updated on track V'+(placed.index+1)+'.');return placed;
      } catch(error){try{await call('abort',{id:stage.id});}catch(_){}throw error;}
    }
  };
  window.LegendaRequire=function(name){
    if(name==='uxp')return {storage:{localFileSystem:storage},entrypoints:{setup:function(){}}};
    if(name==='./premiere.js')return bridge;
    if(!/^\.\/[a-z0-9.-]+\.(js|json)$/i.test(name))throw new Error('Module not allowed.');
    return nodeRequire(path.join(root,name.slice(2)));
  };
  async function readDefaultConnection(){
    var local=nodeRequire('process').env.LOCALAPPDATA;
    if(!local)return null;
    var file=path.join(local,'Legenda Studio','Engine-0.4.0-EN','runtime','connection.json');
    try {return await nodeFs.promises.readFile(file,'utf8');}
    catch(error){if(error.code==='ENOENT')return null;throw error;}
  }
  async function recordHostStatus(ready,message){
    try {
      var folder=path.join(process.env.LOCALAPPDATA || '', 'Legenda Studio','Diagnostics');
      await nodeFs.promises.mkdir(folder,{recursive:true});
      await nodeFs.promises.writeFile(path.join(folder,'premiere-bridge.json'),JSON.stringify({
        time:new Date().toISOString(),ready:ready,message:String(message || '').slice(0,1000)
      },null,2),'utf8');
    } catch(_){}
  }
  window.LegendaCEP={call:call,readDefaultConnection:readDefaultConnection,ensureEngine:ensureEngine,recordHostStatus:recordHostStatus};
  document.getElementById('saveCompanion').addEventListener('click',async function(){
    try {
      var destination=saveFile('motor-local.zip','zip');
      if(!destination)return;
      await nodeFs.promises.copyFile(path.join(root,'motor-local.zip'),destination.nativePath);
      document.getElementById('status').textContent='Engine saved. Extract the ZIP and follow its README.md.';
    } catch(error){document.getElementById('status').textContent=error.message;}
  });
})();
