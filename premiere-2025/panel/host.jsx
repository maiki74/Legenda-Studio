// javascript · host.jsx · CEP timeline bridge · Windows · Premiere ExtendScript ES3
var LegendaStudioCEP=(function(){
  var ticks=254016000000,operations={},nextId=0;
  function fail(message){throw new Error(message);}
  function normal(path){return String(path).replace(/\\/g,'/').toLowerCase();}
  function active(){if(!app.project || !app.project.activeSequence)fail('Open a project and a sequence on the timeline.');return app.project.activeSequence;}
  function projectId(){return String(app.project.documentID || app.project.path);}
  function validate(context){var seq=active();if(projectId()!==context.projectId || String(seq.sequenceID)!==context.sequenceId)fail('The sequence changed. Return to the sequence used for transcription.');return seq;}
  function finite(value){return typeof value==='number' && isFinite(value);}
  function json(value){
    if(value===null || value===undefined)return 'null';
    if(typeof value==='string')return '"'+value.replace(/[\\"\u0000-\u001f\u2028\u2029]/g,function(c){var map={'\\':'\\\\','"':'\\"','\n':'\\n','\r':'\\r','\t':'\\t'};if(map[c])return map[c];return '\\u'+('0000'+c.charCodeAt(0).toString(16)).slice(-4);})+'"';
    if(typeof value==='number')return isFinite(value)?String(value):'null';
    if(typeof value==='boolean')return value?'true':'false';
    var result=[],i;
    if(value instanceof Array){for(i=0;i<value.length;i++)result.push(json(value[i]));return '['+result.join(',')+']';}
    for(i in value)if(Object.prototype.hasOwnProperty.call(value,i))result.push(json(i)+':'+json(value[i]));return '{'+result.join(',')+'}';
  }
  function time(seconds){var t=new Time();t.seconds=seconds;return t;}
  function mediaPath(item){try{return item.getMediaPath();}catch(_){return '';}}
  function snapshot(track){
    var out=[];for(var i=0;i<track.clips.numItems;i++){var clip=track.clips[i];out.push({path:mediaPath(clip.projectItem),start:clip.start.seconds,end:clip.end.seconds});}
    out.sort(function(a,b){return a.start-b.start;});return out;
  }
  function same(actual,expected,tolerance){
    if(!expected || actual.length!==expected.length)return false;
    for(var i=0;i<actual.length;i++)if(normal(actual[i].path)!==normal(expected[i].path) || Math.abs(actual[i].start-expected[i].start)>tolerance || Math.abs(actual[i].end-expected[i].end)>tolerance)return false;
    return true;
  }
  function ownedTrack(seq,index,expected){
    if(index<0 || index>=seq.videoTracks.numTracks)fail('The caption track was removed.');
    var track=seq.videoTracks[index];if(!same(snapshot(track),expected,.0001))fail('The track was edited outside the plugin. Update stopped to preserve your edit.');return track;
  }
  function captionBin(){
    var root=app.project.rootItem;
    for(var i=0;i<root.children.numItems;i++)if(root.children[i].type===2 && root.children[i].name==='Legenda Studio CEP EN')return root.children[i];
    return root.createBin('Legenda Studio CEP EN');
  }
  function findSources(bin){var found={};for(var i=0;i<bin.children.numItems;i++){var item=bin.children[i],path=mediaPath(item);if(path)found['p:'+normal(path)]=item;}return found;}
  function emptyTop(seq){
    var before=seq.videoTracks.numTracks;
    try {app.enableQE();var q=qe.project.getActiveSequence();if(q)q.addTracks(1,Math.max(0,before-1),0);} catch(_){}
    var count=seq.videoTracks.numTracks;
    if(count>before && seq.videoTracks[count-1].clips.numItems===0)return count-1;
    if(count===before && count>0 && seq.videoTracks[count-1].clips.numItems===0)return count-1;
    fail('Create an empty video track above the others and try again. Automatic track creation could not be confirmed in this Premiere version.');
  }
  function clearMuted(track){
    if(!track.isMuted())fail('The reserve track was enabled outside the plugin. Nothing was removed.');
    var limit=track.clips.numItems;
    while(track.clips.numItems && limit-->0){var before=track.clips.numItems;track.clips[before-1].remove(false,false);if(track.clips.numItems>=before)fail('Premiere could not clear the reserve track.');}
    if(track.clips.numItems)fail('The reserve track is not empty.');
  }
  function prepare(payload){
    var context=payload.context,result=payload.result,seq=validate(context),clips=result.clips,offset=result.timingOffsetSeconds || 0;
    if(!clips || !clips.length || clips.length>5000)fail('Invalid graphic count.');
    var graphicPath=normal(clips[0].path);
    var prefix=graphicPath.substring(0,graphicPath.lastIndexOf('/')+1);
    if(prefix.indexOf('/exports/render-cache/')<0)fail('Graphics must come from the local engine cache.');
    var previous=-1,missing=[],i,key,bin=captionBin(),sources=findSources(bin);
    for(i=0;i<clips.length;i++){
      var clip=clips[i];
      if(!finite(clip.start)||!finite(clip.end)||clip.start<previous-.0001||clip.end<=clip.start||normal(clip.path).indexOf(prefix)!==0||context.start+clip.start+offset<0)fail('Invalid caption timing or paths.');
      previous=clip.end;
      if(!(new File(clip.path)).exists)fail('Rendered graphic not found.');
      key='p:'+normal(clip.path);if(!sources[key]){missing.push(clip.path);sources[key]=true;}
    }
    if(missing.length){if(!app.project.importFiles(missing,true,bin,false))fail('Premiere could not import the graphics.');sources=findSources(bin);}
    for(i=0;i<clips.length;i++){
      var item=sources['p:'+normal(clips[i].path)];if(!item || item===true)fail('Imported graphic not found.');
      item.setInPoint(0,1);item.setOutPoint(clips[i].end-clips[i].start,1);
    }
    var target=payload.target,activeIndex=null,oldClips=[];
    if(target){ownedTrack(seq,target.index,target.clips);activeIndex=target.index;oldClips=target.clips;}
    else if(payload.recover){
      for(i=seq.videoTracks.numTracks-1;i>=0;i--){
        var candidate=seq.videoTracks[i];if(candidate.name!=='Legenda Studio CEP EN' || candidate.isMuted())continue;
        var records=snapshot(candidate),owned=records.length>0;
        for(var j=0;j<records.length && owned;j++)owned=normal(records[j].path).indexOf(prefix)===0 && records[j].start>=context.start-.001 && records[j].end<=context.end+10;
        if(owned){activeIndex=i;oldClips=records;break;}
      }
    }
    var stageIndex;
    if(target && target.spareIndex!==undefined && target.spareIndex!==null){ownedTrack(seq,target.spareIndex,target.spareClips);stageIndex=target.spareIndex;clearMuted(seq.videoTracks[stageIndex]);}
    else {stageIndex=emptyTop(seq);seq.videoTracks[stageIndex].setMute(1);}
    if(stageIndex===activeIndex)fail('Invalid reserve track.');
    seq.videoTracks[stageIndex].name='Legenda Studio CEP EN · reserve';
    var id=String((new Date()).getTime())+'-'+String(++nextId);
    operations[id]={context:context,result:result,stageIndex:stageIndex,activeIndex:activeIndex,oldClips:oldClips,placed:0};
    return {id:id,index:stageIndex};
  }
  function place(payload){
    var op=operations[payload.id];if(!op)fail('Application operation not found.');var seq=validate(op.context),track=seq.videoTracks[op.stageIndex],sources=findSources(captionBin());
    if(payload.start!==op.placed)fail('Invalid application order.');
    var end=Math.min(payload.start+Math.min(payload.limit || 12,24),op.result.clips.length);
    for(var i=payload.start;i<end;i++){
      var clip=op.result.clips[i],item=sources['p:'+normal(clip.path)];if(!item)fail('The caption media changed.');
      track.overwriteClip(item,time(op.context.start+clip.start+(op.result.timingOffsetSeconds||0)).ticks);op.placed++;
    }
    return {placed:op.placed};
  }
  function commit(payload){
    var op=operations[payload.id];if(!op)fail('Application operation not found.');var seq=validate(op.context),track=seq.videoTracks[op.stageIndex],records=snapshot(track),expected=[];
    for(var i=0;i<op.result.clips.length;i++){var clip=op.result.clips[i];expected.push({path:clip.path,start:op.context.start+clip.start+(op.result.timingOffsetSeconds||0),end:op.context.start+clip.end+(op.result.timingOffsetSeconds||0)});}
    if(!same(records,expected,1/op.context.fps+.001))fail('Caption count or timing did not match. The previous version remains visible.');
    if(op.activeIndex!==null)ownedTrack(seq,op.activeIndex,op.oldClips);
    track.name='Legenda Studio CEP EN';track.setMute(0);
    if(op.activeIndex!==null){seq.videoTracks[op.activeIndex].setMute(1);seq.videoTracks[op.activeIndex].name='Legenda Studio CEP EN · reserve';}
    delete operations[payload.id];
    return {index:op.stageIndex,clips:records,spareIndex:op.activeIndex,spareClips:op.oldClips};
  }
  function capture(){
    var seq=active(),selection=seq.getSelection();if(!selection || !selection.length)fail('Select a speech clip on the timeline.');var found={},items=[],i;
    for(i=0;i<selection.length;i++){
      var clip=selection[i],source=clip.projectItem,path=mediaPath(source);if(!path || (source.isSequence && source.isSequence()))fail('Use a direct media clip without a nested sequence.');
      var a=clip.inPoint.seconds,b=clip.outPoint.seconds,start=clip.start.seconds,end=clip.end.seconds;
      if((clip.isSpeedReversed && clip.isSpeedReversed()) || Math.abs((b-a)-(end-start))>.08)fail('Export audio first for clips with speed changes.');
      var key='s:'+normal(path)+'|'+a.toFixed(5)+'|'+start.toFixed(5)+'|'+end.toFixed(5);
      if(!found[key]){found[key]=true;items.push({path:path,sourceIn:a,sourceOut:b,start:start,end:end});}
    }
    if(items.length!==1)fail('Select one clip at a time. Linked audio and video are supported.');
    var result=items[0],settings=seq.getSettings(),fps=ticks/Number(seq.timebase);
    if(!finite(fps)||fps<10||fps>120)fail('Invalid sequence frame rate.');
    result.duration=result.end-result.start;result.width=Number(settings.videoFrameWidth || seq.frameSizeHorizontal);result.height=Number(settings.videoFrameHeight || seq.frameSizeVertical);result.fps=fps;
    result.name=String(result.path).replace(/\\/g,'/').split('/').pop();result.projectId=projectId();result.sequenceId=String(seq.sequenceID);return result;
  }
  function dialog(method,payload){
    var file;if(method==='openJson')file=File.openDialog('Choose connection.json or a session','JSON:*.json',false);
    else file=File.saveDialog(method==='saveCompanion'?'Save motor-local.zip':'Save '+payload.name,method==='saveCompanion'?'ZIP:*.zip':'JSON:*.json');
    if(!file)return null;var name=file.fsName,extension=method==='saveCompanion'?'.zip':'.json';if(name.toLowerCase().slice(-extension.length)!==extension)name+=extension;return name;
  }
  return {dispatch:function(method,payloadText){try{
    var payload=eval('('+payloadText+')'),value;
    if(method==='ping')value={version:'0.4.0',revision:2};
    else if(method==='capture')value=capture();else if(method==='prepare')value=prepare(payload);else if(method==='place')value=place(payload);else if(method==='commit')value=commit(payload);
    else if(method==='abort'){delete operations[payload.id];value=true;}
    else if(method==='openJson'||method==='saveJson'||method==='saveCompanion')value=dialog(method,payload);
    else fail('Action not allowed.');
    return json({ok:true,value:value});
  }catch(error){return json({ok:false,error:String(error.message || error),line:error.line || 0});}}};
})();
$.global.LegendaStudioCEP=LegendaStudioCEP;
