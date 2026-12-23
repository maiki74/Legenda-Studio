const { english, languageLabel } = LegendaRequire("./english-message.js");
// javascript · main.js · Legenda Studio workspace · Windows · Premiere UXP 2026
const uxp = LegendaRequire("uxp");
const bridge = LegendaRequire("./premiere.js");
const { buildLocalRequest } = LegendaRequire("./network-policy.js");
const { parseSeconds } = LegendaRequire("./duration.js");
const fs = uxp.storage.localFileSystem;
const $ = id => document.getElementById(id);
const keys = ["pop", "clean", "neon", "podcast", "box", "pink", "reference", "referenceYellow", "beast", "italic", "tiktok", "threeD"];
const cards = [
  ["pop","Hormozi","#FFE65C","outline",""],["beast","Beast","#FFE65C","outline","italic"],
  ["clean","Impacto","#FFFFFF","outline","impact"],["neon","Gamer","#35E8FF","outline","impact"],
  ["italic","Itálico","#FFFFFF","outline","italic"],["podcast","Hype","#FFFFFF","outline",""],
  ["tiktok","TikTok","#FFFFFF","clean","flat"],["threeD","3D","#FFE65C","3d","depth"],
  ["box","Caixa","#FFFFFF","clean","flat"],["pink","Rosa","#FF8FCD","outline",""],
  ["reference","Vídeo branco","#FFFFFF","clean","flat"],["referenceYellow","Vídeo amarelo","#FFE65C","clean","flat"]
];
let activeFilter="all", wordMode="auto";
const animations = ["pop", "fade", "slide", "none"];
const state = { page: "transcribe", busy: false, connection: null, connected: false, context: null,
  words: [], cues: [], cueIndex: 0, presets: LegendaRequire("./presets.json"), fonts: [], languages: [], translationLanguages: [],
  language: "pt", original: null, translated: false, edited: false };
const navigationIds = new Set(["navTranscribe", "navStyle", "navReview", "styleText", "styleLook", "styleMotion", "reviewText", "reviewTiming", "goTranscribe"]);
let draftTimer;
let previewTimer, previewRevision=0;
let timelineTimer, timelineRevision=0;
let styleUpdateDepth=0;
state.initialized=false;
state.applyTarget=null;state.liveRendering=false;
const styleControlIds=new Set(["fontSize","color","strokeColor","stroke","y","animationMs","popOutIntensity","bloom","minDuration","timingMode","font","entry","exit","uppercase","box","holdUntilNext","renderMode","preset","glowEnabled","autoTimeline"]);
$("version").textContent = "v"+LegendaRequire("./manifest.json").version;

function selected(id) { return Math.max(0, $(id).selectedIndex); }
function select(id, index) {
  const field=$(id);field.selectedIndex=Math.max(0,Math.min(index,field.options.length-1));
}
function populate(id, values, index=0) {
  const menu = $(id); menu.innerHTML = "";
  for (const value of values) { const item = document.createElement("option"); item.textContent=value; item.value=String(menu.options.length); menu.appendChild(item); }
  select(id, index);
}
function show(id, visible) { $(id).style.display = visible ? "block" : "none"; }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function status(message, fraction, error=false) {
  $("status").textContent=english(message); $("status").className=error ? "error" : "";
  if (fraction !== undefined) $("progress").value=Math.round(fraction*100);
}
function updateActions() {
  $("primaryAction").textContent = !state.connected ? "Conectar motor" :
    state.page === "style" ? "Gerar legendas" :
    state.page === "transcribe" || !state.cues.length ? "Transcrever seleção" : "Aplicar na timeline";
  $("backToTranscribe").style.display=state.page==="style" ? "" : "none";
  $("selectionSummary").style.display=state.page==="style" ? "flex" : "none";
  $("regroup").style.display=state.cues.length ? "" : "none";
  paintPresetSelection();
  show("secondaryAction", state.page === "style" && state.cues.length > 0);
  $("previousCue").disabled=state.busy || state.cueIndex<=0;
  $("nextCue").disabled=state.busy || state.cueIndex>=state.cues.length-1;
  $("regroup").textContent="Apply up to "+wordCount()+" words";
  $("regroup").disabled=state.busy || !state.cues.length;
  $("restoreOriginal").disabled=state.busy || !state.original;
  $("translate").disabled=state.busy || !state.connected || !state.cues.length || state.translated;
  const destination=state.translationLanguages[selected("targetLanguage")];
  $("translate").textContent=destination ? "Translate to "+destination.label : "Translate reviewed text";
}
function setBusy(value) {
  state.busy=value;
  for (const element of document.querySelectorAll("button, input, textarea, select")) {
    element.disabled=value && !navigationIds.has(element.id) && !(state.liveRendering && styleControlIds.has(element.id));
  }
  updateActions();
}
async function guarded(work) {
  if (state.busy) return;
  setBusy(true);
  try { await work(); }
  catch (error) { status(error.message || String(error), undefined, true); }
  finally { setBusy(false); }
}
function setPage(name) {
  state.page=name;
  for (const page of ["transcribe", "style", "review"]) {
    const title=page[0].toUpperCase()+page.slice(1);
    show("page"+title, name===page);
    $("nav"+title).setAttribute("variant", name===page ? "primary" : "secondary");
  }
  $("viewport").scrollTop=0; updateActions();
  if (name === "style") schedulePreview();
  if (name === "review") showEditor();
}
function setSubpage(prefix, name, choices) {
  for (const item of choices) {
    const title=item[0].toUpperCase()+item.slice(1);
    show(prefix+"Panel"+title, name===item);
    $(prefix+title).setAttribute("variant", name===item ? "primary" : "secondary");
  }
}
function wordCount() {
  const value=Number($("count").value);
  return Number.isInteger(value) && value>=1 && value<=12 ? value : 3;
}
function syncWordCount(value) {
  $("count").value=String(value);
  $("styleCount").value=String(value);
  wordMode=arguments[1] || "manual";
  for(const button of document.querySelectorAll("[data-words]"))
    button.classList.toggle("chosen",button.dataset.words===(wordMode==="auto" ? "auto" : String(value)));
}
function renderPresetCards() {
  const grid=$("presetCards");grid.textContent="";
  for(const [key,label,color,category,art] of cards) {
    if(activeFilter!=="all" && category!==activeFilter)continue;
    const button=document.createElement("button");button.className="preset-card";button.dataset.preset=key;
    const sample=document.createElement("div");sample.className="preset-art";
    const text=document.createElement("span");text.className=art;text.style.setProperty("--sample",color);
    text.textContent=["tiktok","threeD"].includes(key) ? "salve" : "SALVE";
    const name=document.createElement("span");name.className="preset-name";name.textContent=label;
    sample.appendChild(text);button.append(sample,name);
    button.addEventListener("click",()=>{
      if(state.busy)return;
      select("preset",keys.indexOf(key));$("preset").dispatchEvent(new Event("change"));
    });
    grid.appendChild(button);
  }
  paintPresetSelection();
}
function paintPresetSelection() {
  const key=keys[selected("preset")], label=cards.find(item=>item[0]===key)?.[1] || "Hormozi";
  for(const card of $("presetCards").children) {
    const active=card.dataset.preset===key;card.classList.toggle("selected",active);card.setAttribute("aria-pressed",String(active));
  }
  $("selectedPresetLabel").textContent=label;
  $("selectedAnimationLabel").textContent=selected("entry")===3 && selected("exit")===3 ? "Nenhuma" :
    $("entry").options[selected("entry")]?.textContent || "Nenhuma";
}
function readCount() {
  const value=Number($("count").value);
  if (!Number.isInteger(value) || value<1 || value>12) throw new Error("Choose 1 to 12 words per caption.");
  return value;
}
async function request(path, payload) {
  const local=buildLocalRequest(state.connection, path, payload);
  let response;
  try { response=await fetch(local.url, local.options); }
  catch (error) {
    if (/Manifest entry not found|Permission denied to the url/i.test(error.message || String(error))) {
      throw new Error("Restart Premiere to load the updated permission. Check the version below the plugin name.");
    }
    throw new Error("Local engine is not responding. Check the companion installation and click Connect.");
  }
  const result=await response.json();
  if (!response.ok) throw new Error(result.error || "HTTP error "+response.status);
  return result;
}
async function runJob(path, payload) {
  const {jobId}=await request(path,payload);
  for (;;) {
    await new Promise(resolve=>setTimeout(resolve,700));
    const job=await request("/v1/jobs/"+jobId);
    status(job.message,job.progress);
    if (job.status==="error") throw new Error(job.message);
    if (job.status==="done") return job.result;
  }
}
async function readJSON() {
  const file=await fs.getFileForOpening({types:["json"]});
  return file ? JSON.parse(await file.read()) : null;
}
async function saveJSON(name, value) {
  const file=await fs.getFileForSaving(name,{types:["json"]});
  if (file) { await file.write(JSON.stringify(value,null,2)); status("File saved."); }
}
function style() {
  return {preset:keys[selected("preset")],font:state.fonts[selected("font")] || "Arial Black",
    fontSize:Number($("fontSize").value),color:$("color").value.trim(),stroke:Number($("stroke").value),strokeColor:$("strokeColor").value.trim(),
    timingMode:selected("timingMode")===0 ? "speech" : "custom",minDuration:selected("timingMode")===0 ? 0 : readMinimumSeconds(),holdUntilNext:selected("timingMode")!==0 && $("holdUntilNext").checked,renderMode:selected("renderMode")===0 ? "fast" : "compatible",
    uppercase:$("uppercase").checked,box:$("box").checked,bloom:$("glowEnabled").checked ? Number($("bloom").value) : 0,
    y:Number($("y").value),entry:animations[selected("entry")],exit:animations[selected("exit")],animationMs:Number($("animationMs").value),popOutIntensity:Number($("popOutIntensity").value)};
}
function readMinimumSeconds() {
  const value=parseSeconds($("minDuration").value);
  if(!Number.isFinite(value))throw new Error("Invalid minimum duration. Use 0 to 10 seconds, such as 0.5 or 1.5.");
  return value;
}
function applyStyle(value) {styleUpdateDepth++;try {applyStyleFields(value);} finally {styleUpdateDepth--;}}
function applyStyleFields(value) {
  if (!value) return;
  if (value.preset) select("preset",Math.max(0,keys.indexOf(value.preset)));
  if (value.font && state.fonts.length) {
    const index=state.fonts.indexOf(value.font);
    if (index>=0) select("font",index);
  }
  for (const field of ["fontSize","color","stroke","strokeColor","y","animationMs","minDuration"]) if (value[field]!==undefined) $(field).value=String(value[field]);
  $("popOutIntensity").value=String(value.popOutIntensity ?? 35);
  for (const field of ["uppercase","box","holdUntilNext"]) if (value[field]!==undefined) $(field).checked=Boolean(value[field]);
  // Migrate the accidentally prolonged 0.3.0 defaults to speech timing.
  select("timingMode",value.timingMode==="custom" ? 1 : 0);
  show("customDurationOptions",selected("timingMode")!==0);
  if(value.renderMode) select("renderMode",value.renderMode==="fast" ? 0 : 1);
  if (value.bloom!==undefined) { $("glowEnabled").checked=value.bloom>0; $("bloom").value=String(value.bloom || 40); }
  if (value.entry) select("entry",Math.max(0,animations.indexOf(value.entry)));
  if (value.exit) select("exit",Math.max(0,animations.indexOf(value.exit)));
  show("bloomOptions",$("glowEnabled").checked);
  updateMotionOptions();
  paintPalettes();
  paintPresetSelection();
}
function paintPalettes() {
  for (const [container,field,sample] of [["textPalette","color","textColorSample"],["strokePalette","strokeColor","strokeColorSample"]]) {
    const value=$(field).value.trim();
    $(sample).style.backgroundColor=/^#[a-f0-9]{6}$/i.test(value) ? value : "#222222";
    for (const chip of $(container).children) chip.className="color-chip"+(chip.getAttribute("data-color").toLowerCase()===value.toLowerCase() ? " chosen" : "");
  }
}
function createPalettes() {
  const colors=["#FFFFFF","#DDDDDD","#999999","#555555","#11121B","#000000","#FFE65C","#75F8FF","#FF8FCD","#FF3D3D","#69EB80","#AC8AFF"];
  // Three brightness levels over the RGB color wheel, plus neutral/preset colors.
  for (const [low,high] of [[0,255],[110,255],[0,145]]) {
    for(let h=0;h<12;h++) {
      const chroma=high-low, sector=h/2, x=Math.round(chroma*(1-Math.abs(sector%2-1)));
      const rgb=[[chroma,x,0],[x,chroma,0],[0,chroma,x],[0,x,chroma],[x,0,chroma],[chroma,0,x]][Math.floor(sector)].map(v=>v+low);
      colors.push("#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join(""));
    }
  }
  for(const [container,field] of [["textPalette","color"],["strokePalette","strokeColor"]]) {
    for(const color of [...new Set(colors)]) {
      const chip=document.createElement("div");chip.className="color-chip";chip.style.backgroundColor=color;
      chip.setAttribute("data-color",color);chip.setAttribute("role","button");chip.setAttribute("tabindex","0");chip.setAttribute("aria-label",color);chip.setAttribute("title",color);
      const choose=()=>{if(!state.busy || state.liveRendering){$(field).value=color;styleChanged();}};
      chip.addEventListener("click",choose);chip.addEventListener("keydown",event=>{if(event.key==="Enter" || event.key===" "){event.preventDefault();choose();}});
      $(container).appendChild(chip);
    }
  }
  paintPalettes();
}
function updateMotionOptions() {show("popOutOptions",selected("exit")===0);}
function validStyleFields() {
  if(!["color","strokeColor"].every(id=>/^#[a-f0-9]{6}$/i.test($(id).value.trim())))return false;
  if(selected("timingMode")!==0 && !Number.isFinite(parseSeconds($("minDuration").value)))return false;
  return [["fontSize",16,240],["stroke",0,12],["y",10,98],["animationMs",40,800],["popOutIntensity",0,100],["bloom",0,100]].every(([id,min,max])=>{
    const raw=String($(id).value).trim(),value=Number(raw);return raw!=="" && Number.isFinite(value) && value>=min && value<=max;
  });
}
function schedulePreview() {
  clearTimeout(previewTimer); previewRevision++;
  if(!validStyleFields())return;
  previewTimer=setTimeout(()=>{if(state.connected && (!state.busy || state.liveRendering) && state.page==="style")updatePreview(true).catch(error=>{if(!state.busy)status(error.message,undefined,true);});},280);
}
function styleChanged() {if(styleUpdateDepth)return;paintPalettes();paintPresetSelection();scheduleDraft();schedulePreview();scheduleTimeline();}
function scheduleTimeline() {
  clearTimeout(timelineTimer);timelineRevision++;
  if(styleUpdateDepth || !state.initialized || !$("autoTimeline").checked || !state.context || !state.cues.length || !state.connected || !validStyleFields())return;
  timelineTimer=setTimeout(()=>refreshTimeline().catch(()=>{}),550);
}
async function refreshTimeline() {
  if(state.busy || !$("autoTimeline").checked || !state.context || !state.cues.length)return;
  const revision=timelineRevision;
  state.liveRendering=true;setBusy(true);
  try {await applyToTimeline(revision);}
  catch(error){$("autoTimeline").checked=false;status("Automatic updates paused: "+error.message,undefined,true);}
  finally {
    state.liveRendering=false;setBusy(false);
    if(revision!==timelineRevision && $("autoTimeline").checked)scheduleTimeline();
  }
}
function session() {
  return {kind:"legenda-session",version:2,context:state.context,words:state.words,cues:state.cues,style:style(),
    language:state.language,original:state.original,translated:state.translated,edited:state.edited,
    offsetMs:Number($("offsetMs").value),wordsPerCaption:wordCount(),wordMode,autoTimeline:$("autoTimeline").checked,liveUpdateVersion:1};
}
async function saveDraft() {
  const folder=await fs.getDataFolder(), file=await folder.createFile("session-draft.json",{overwrite:true});
  await file.write(JSON.stringify(session()));
}
function scheduleDraft() { clearTimeout(draftTimer); draftTimer=setTimeout(()=>saveDraft().catch(()=>{}),500); }
function sourceSummary() {
  const c=state.context;
  $("sourceName").textContent=c ? c.name : "No clip loaded";
  $("sourceMeta").textContent=c ? `${c.duration.toFixed(1)} s · ${c.width} × ${c.height} · ${c.fps.toFixed(2)} fps` : "Transcribe reads the selection automatically.";
}
function timeLabel(value) { return Math.floor(value/60).toString().padStart(2,"0")+":"+(value%60).toFixed(2).padStart(5,"0"); }
function renderCueRows() {
  const list=$("cueList"); list.innerHTML="";
  const first=Math.max(0,Math.min(state.cueIndex-2,state.cues.length-5));
  for (let index=first; index<Math.min(first+5,state.cues.length); index++) {
    const cue=state.cues[index], row=document.createElement("div"); row.className="cue-row"+(index===state.cueIndex ? " active" : "");
    const time=document.createElement("span"); time.className="cue-time"; time.textContent=timeLabel(cue.start);
    const words=document.createElement("span"); words.className="cue-words"; words.textContent=cue.text;
    row.appendChild(time); row.appendChild(words);
    row.addEventListener("click",()=>{ if (!state.busy) { state.cueIndex=index; showEditor(); } });
    list.appendChild(row);
  }
}
function showEditor() {
  state.cueIndex=Math.max(0,Math.min(state.cueIndex,state.cues.length-1));
  const cue=state.cues[state.cueIndex];
  show("emptyReview",!cue); show("cueEditor",Boolean(cue));
  $("reviewSummary").textContent=state.cues.length ? `${state.cues.length} captions · ${state.translated ? "Translation" : "Original text"}` : "Transcribe a clip to get started.";
  if (cue) {
    $("cuePosition").textContent=`${state.cueIndex+1} of ${state.cues.length}`;
    $("cueText").value=cue.text; $("cueStart").value=cue.start.toFixed(3); $("cueEnd").value=cue.end.toFixed(3);
    $("cueColor").value=cue.captionColor || "";
    show("cueColorField",["reference","referenceYellow"].includes(keys[selected("preset")]));
    renderCueRows();
  }
  updateActions();
}
function timingInfo() {
  const value=Number($("offsetMs").value), fps=state.context?.fps || 30;
  $("timingInfo").textContent=!Number.isFinite(value) || Math.abs(value)>10000 ? "Use a value between −10000 and +10000 ms." :
    value===0 ? "No offset." : `${value<0 ? "Moving earlier by" : "Moving later by"} ${Math.abs(value).toFixed(1)} ms · ${Math.abs(Math.round(value*fps/1000))} frame(s)`;
}
function shiftAll(frames) {
  if (!state.context) { status("Load a clip or transcribe the selection first.",undefined,true); return; }
  const fps=state.context.fps, next=(Math.round(Number($("offsetMs").value)*fps/1000)+frames)*1000/fps;
  if (!Number.isFinite(next) || Math.abs(next)>10000) return;
  $("offsetMs").value=next.toFixed(3); timingInfo(); scheduleDraft();
}
function editCueTime(field) {
  const cue=state.cues[state.cueIndex]; if (!cue) return;
  const value=Number($(field==="start" ? "cueStart" : "cueEnd").value);
  const candidate={...cue,[field]:value}, previous=state.cues[state.cueIndex-1], next=state.cues[state.cueIndex+1];
  if (!Number.isFinite(value) || candidate.start<0 || candidate.end<=candidate.start || candidate.end>state.context.duration+0.001 ||
      (previous && candidate.start<previous.end-0.00001) || (next && candidate.end>next.start+0.00001)) {
    showEditor(); status("Timing must stay within the clip without overlapping another caption.",undefined,true); return;
  }
  cue[field]=value; state.edited=true; renderCueRows(); scheduleDraft(); status("Caption timing updated.");
}
function nudgeCue(direction) {
  const cue=state.cues[state.cueIndex]; if (!cue || !state.context) return;
  const delta=direction/state.context.fps, start=cue.start+delta, end=cue.end+delta;
  const previous=state.cues[state.cueIndex-1], next=state.cues[state.cueIndex+1];
  if (start<0 || end>state.context.duration || (previous && start<previous.end-0.00001) || (next && end>next.start+0.00001)) {
    status("No room to move this caption. Adjust Start/End or move all captions on the Timing tab.",undefined,true); return;
  }
  cue.start=start; cue.end=end; state.edited=true; showEditor(); scheduleDraft(); status("Caption moved by one frame.");
}

async function connectTo(connection, remember=true) {
  buildLocalRequest(connection,"/v1/status");
  state.connection=connection;
  const info=await request("/v1/status"), fontInfo=await request("/v1/fonts");
  const previous=state.desiredStyle || style();
  state.presets=info.presets;
  state.languages=[...info.languages.map(l=>({...l,label:languageLabel(l.code,l.label)})),{code:"auto",label:"Automatically detect language"}];
  state.translationLanguages=info.translationLanguages.map(l=>({...l,label:languageLabel(l.code,l.label)})); state.fonts=fontInfo.fonts;
  populate("language",state.languages.map(l=>l.label),state.languages.findIndex(l=>l.code==="pt"));
  populate("targetLanguage",state.translationLanguages.map(l=>l.label),state.translationLanguages.findIndex(l=>l.code==="en"));
  populate("font",state.fonts,state.fonts.indexOf("Arial Bold"));
  state.connected=true; $("connectionStatus").textContent=english(info.modelReady ? "Engine connected · Whisper ready" : "Engine connected · model not installed");
  $("connect").textContent="Reconectar";
  if (remember) {
    const folder=await fs.getDataFolder(), saved=await folder.createFile("connection.json",{overwrite:true});
    await saved.write(JSON.stringify(connection));
  }
  applyStyle(previous); state.desiredStyle=null; updateActions();
  status(info.modelReady ? "Connected. Select a clip on the timeline and click Transcribe selection." : "Prepare the model with setup.ps1 -Install -DownloadModel.");
}
async function connect() {
  const local=await window.LegendaCEP.ensureEngine();
  if (!local) {
    const connection=await readJSON();
    if (connection) await connectTo(connection);
    return;
  }
  let lastError;
  for (let attempt=0;attempt<40;attempt++) {
    try {
      const raw=await window.LegendaCEP.readDefaultConnection();
      if (raw!==null) {await connectTo(JSON.parse(raw));return;}
    } catch (error) {lastError=error;}
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  throw lastError || new Error("The local engine could not start. Run start-engine.ps1 to see its error.");
}
async function checkPremiere() {
  $("hostStatus").textContent="Verificando comunicação";
  try {
    await bridge.checkHost();
    $("hostStatus").textContent=english("Premiere scripting ready");
    await window.LegendaCEP.recordHostStatus(true,"ready");
  } catch (error) {
    $("hostStatus").textContent=english("Premiere scripting unavailable");
    const message=error.message || String(error);
    $("hostStatus").title=message;
    status("Falha na comunicação com o Premiere. "+english(message),undefined,true);
    await window.LegendaCEP.recordHostStatus(false,message);
  }
}
async function backupSession(prefix) {
  if (!state.cues.length) return;
  const folder=await fs.getDataFolder(), file=await folder.createFile(prefix+"-"+Date.now()+".json",{overwrite:false});
  await file.write(JSON.stringify(session()));
}
async function capture() {
  const context=await bridge.captureSelection();
  if (state.context && (state.context.path!==context.path || state.context.start!==context.start || state.context.sourceIn!==context.sourceIn)) {
    await backupSession("before-clip"); state.applyTarget=null;state.words=[]; state.cues=[]; state.original=null; state.translated=false; state.edited=false; $("offsetMs").value="0";
  }
  state.context=context; sourceSummary(); timingInfo(); showEditor(); scheduleDraft(); status("Selection loaded. Ready to transcribe.");
}
async function translateCues() {
  if (!state.context || !state.cues.length) throw new Error("Transcribe the selection first.");
  if (state.translated) throw new Error("Use Restore original before creating another translation.");
  const target=state.translationLanguages[selected("targetLanguage")];
  if (!target) throw new Error("Choose the target language on the Transcribe tab.");
  const original=clone({words:state.words,cues:state.cues,language:state.language,edited:state.edited});
  const result=await runJob("/v1/translate",{duration:state.context.duration,cues:state.cues,
    sourceLanguage:state.language,targetLanguage:target.code,wordsPerCaption:readCount()});
  state.original=original; state.words=result.words; state.cues=result.cues; state.language=target.code;
  state.translated=true; state.edited=false; state.cueIndex=0; showEditor(); await saveDraft();
  status("Translation complete. Review the text and estimated timing.",1);
}
async function transcribe() {
  if (!state.connected) { await connect(); return; }
  const count=readCount(), context=await bridge.captureSelection();
  const language=state.languages[selected("language")];
  if (!language) throw new Error("Connect the engine and choose a language.");
  await backupSession("before-transcription");
  const result=await runJob("/v1/transcribe",{...context,language:language.code,device:"cuda",vocabulary:$("vocabulary").value,wordsPerCaption:count});
  state.context=context; state.words=result.words; state.cues=result.cues; state.language=result.language;
  state.applyTarget=null;
  state.original=null; state.translated=false; state.edited=false; state.cueIndex=0; $("offsetMs").value="0";
  sourceSummary(); timingInfo(); showEditor(); setPage("review"); await saveDraft();
  status(`${state.cues.length} captions transcribed on the GPU. Review them or choose a style.`,1);
  if ($("translateEnabled").checked) await translateCues();
}
async function updatePreview(automatic=false) {
  if(automatic && !state.connected) return;
  if (!state.connected) { await connect(); if (!state.connected) return; }
  const revision=++previewRevision;
  const context=state.context || {width:1920,height:1080};
  const factor=Math.min(1,720/context.width,720/context.height);
  const previewStyle=style(), cue=state.cues[state.cueIndex];
  if(["reference","referenceYellow"].includes(previewStyle.preset) && cue?.captionColor)
    previewStyle.color=cue.captionColor==="yellow" ? "#FFE65C" : "#FFFFFF";
  const result=await request("/v1/preview",{style:previewStyle,text:cue?.text || "Your captions, your style",
    width:Math.max(240,Math.round(context.width*factor)),height:Math.max(240,Math.round(context.height*factor))});
  if(revision!==previewRevision) return;
  $("previewImage").src=result.image; show("previewImage",true); show("previewPlaceholder",false);
  if(!automatic)status("Style preview updated. The animation appears on the timeline.");
}
async function applyToTimeline(revision=null) {
  if (!state.cues.length) { await transcribe(); return; }
  const offset=Number($("offsetMs").value);
  if (!Number.isFinite(offset) || Math.abs(offset)>10000) throw new Error("Use a global offset between −10000 and +10000 ms.");
  if (Math.min(...state.cues.map(c=>c.start))+state.context.start+offset/1000<0) throw new Error("This offset would place a caption before the start of the timeline.");
  await saveDraft();
  const result=await runJob("/v1/render",{...state.context,cues:state.cues,style:style(),offsetMs:offset});
  if(revision!==null && (revision!==timelineRevision || !$("autoTimeline").checked))return;
  const target=$("autoTimeline").checked ? state.applyTarget : null;
  status(target ? "Updating caption track…" : "Adding captions to a new track…",1);
  let placed;
  try {placed=await bridge.apply(state.context,result,status,target,$("autoTimeline").checked);}
  catch(error) {
    if(error.partialTarget)state.applyTarget=error.partialTarget;
    if(error.timelineDiagnostics) {
      const folder=await fs.getDataFolder(),file=await folder.createFile("timeline-diagnostic.json",{overwrite:true});
      await file.write(JSON.stringify(error.timelineDiagnostics));
    }
    throw error;
  }
  state.applyTarget=$("autoTimeline").checked ? placed : null;
}
async function restoreOriginal() {
  if (!state.original) return;
  await backupSession("translation");
  const original=state.original;
  state.words=clone(original.words); state.cues=clone(original.cues); state.language=original.language;
  state.edited=Boolean(original.edited); state.original=null; state.translated=false; state.cueIndex=0;
  showEditor(); await saveDraft(); status("Original text restored.");
}
async function regroup() {
  if (!state.cues.length) throw new Error("Transcribe the selection first.");
  await backupSession("before-regroup");
  let words=state.words;
  const estimated=state.edited;
  if (estimated) {
    words=[];
    for (const cue of state.cues) {
      const parts=cue.text.trim().split(/\s+/).filter(Boolean), total=parts.reduce((sum,p)=>sum+p.length,0);
      let cursor=cue.start;
      for (const part of parts) {
        const end=cursor+(cue.end-cue.start)*part.length/total;
        words.push({text:part,start:cursor,end:Math.min(cue.end,end)}); cursor=end;
      }
    }
  }
  const result=await request("/v1/group",{words,count:readCount()});
  state.words=words; state.cues=result.cues; state.cueIndex=0; state.edited=false; showEditor(); await saveDraft();
  schedulePreview();scheduleTimeline();
  status(estimated ? "Captions regrouped using reviewed text. Internal word timing is estimated; check synchronization." : "Captions regrouped using word timing.");
}
function restoreSession(value) {styleUpdateDepth++;try {restoreSessionFields(value);} finally {styleUpdateDepth--;}}
function restoreSessionFields(value) {
  if (value.kind!=="legenda-session" || !value.context || !Array.isArray(value.cues)) throw new Error("This file is not a valid session.");
  state.context=value.context; state.words=value.words || []; state.cues=value.cues; state.language=value.language || "pt";
  state.applyTarget=null;$("autoTimeline").checked=value.liveUpdateVersion===1 ? value.autoTimeline!==false : true;
  state.original=value.original || null; state.translated=Boolean(value.translated); state.edited=Boolean(value.edited); state.cueIndex=0;
  $("offsetMs").value=String(value.offsetMs || 0); syncWordCount(value.wordsPerCaption || 3,value.wordMode || "manual");
  applyStyle(value.style); state.desiredStyle=state.fonts.length ? null : value.style;
  sourceSummary(); timingInfo(); showEditor();
}
function onClick(id, work) { $(id).addEventListener("click",()=>guarded(work)); }
for (const name of ["transcribe","style","review"]) $("nav"+name[0].toUpperCase()+name.slice(1)).addEventListener("click",()=>setPage(name));
for (const name of ["text","look","motion"]) $("style"+name[0].toUpperCase()+name.slice(1)).addEventListener("click",()=>setSubpage("style",name,["text","look","motion"]));
for (const name of ["text","timing"]) $("review"+name[0].toUpperCase()+name.slice(1)).addEventListener("click",()=>setSubpage("review",name,["text","timing"]));
$("goTranscribe").addEventListener("click",()=>setPage("transcribe"));
$("secondaryAction").addEventListener("click",()=>setPage("review"));
onClick("connect",connect); onClick("capture",capture); onClick("checkPremiere",checkPremiere);
$("backToTranscribe").addEventListener("click",()=>setPage("transcribe"));
$("styleFilters").addEventListener("click",event=>{
  const button=event.target.closest("[data-filter]");if(!button || state.busy)return;
  activeFilter=button.dataset.filter;
  for(const item of $("styleFilters").children)item.classList.toggle("chosen",item===button);
  renderPresetCards();
});
$("wordChoices").addEventListener("click",event=>{
  const button=event.target.closest("[data-words]");if(!button || state.busy)return;
  const value=button.dataset.words;syncWordCount(value==="auto" ? 12 : Number(value),value==="auto" ? "auto" : "manual");
  scheduleDraft();
});
onClick("primaryAction",async()=>{
  if (!state.connected) { await connect(); return; }
  if (state.page==="style") {
    if (!state.cues.length) await transcribe();
    if (state.cues.length) { setPage("style"); await applyToTimeline(); }
  } else if (state.page==="transcribe" || !state.cues.length) await transcribe();
  else await applyToTimeline();
});
onClick("translate",translateCues); onClick("restoreOriginal",restoreOriginal); onClick("regroup",regroup); onClick("preview",updatePreview);
onClick("saveStyle",()=>saveJSON("my-style.json",{kind:"legenda-style",version:1,style:style()}));
onClick("loadStyle",async()=>{const value=await readJSON();if(!value)return;if(value.kind!=="legenda-style")throw new Error("Choose a saved Legenda Studio style.");applyStyle(value.style);scheduleDraft();await updatePreview();scheduleTimeline();});
onClick("saveSession",()=>saveJSON("caption-session.json",session()));
onClick("loadSession",async()=>{const value=await readJSON();if(!value)return;await backupSession("before-open");restoreSession(value);setPage("review");scheduleDraft();status("Session opened. Apply it to the original sequence.");});
$("previousCue").addEventListener("click",()=>{if(!state.busy){state.cueIndex--;showEditor();}});
$("nextCue").addEventListener("click",()=>{if(!state.busy){state.cueIndex++;showEditor();}});
$("cueText").addEventListener("input",()=>{const cue=state.cues[state.cueIndex];if(cue){cue.text=$("cueText").value;state.edited=true;renderCueRows();scheduleDraft();}});
$("cueColor").addEventListener("change",()=>{
  const cue=state.cues[state.cueIndex];if(!cue)return;
  if($("cueColor").value)cue.captionColor=$("cueColor").value;else delete cue.captionColor;
  state.edited=true;scheduleDraft();schedulePreview();scheduleTimeline();
});
$("cueStart").addEventListener("change",()=>editCueTime("start"));
$("cueEnd").addEventListener("change",()=>editCueTime("end"));
$("cueEarlier").addEventListener("click",()=>nudgeCue(-1)); $("cueLater").addEventListener("click",()=>nudgeCue(1));
$("earlierFrame").addEventListener("click",()=>shiftAll(-1)); $("laterFrame").addEventListener("click",()=>shiftAll(1));
$("resetOffset").addEventListener("click",()=>{$("offsetMs").value="0";timingInfo();scheduleDraft();});
$("offsetMs").addEventListener("input",()=>{timingInfo();scheduleDraft();});
for (const [id,delta] of [["countLess",-1],["countMore",1],["styleCountLess",-1],["styleCountMore",1]]) $(id).addEventListener("click",()=>{syncWordCount(Math.max(1,Math.min(12,wordCount()+delta)));updateActions();scheduleDraft();});
for (const id of ["count","styleCount"]) $(id).addEventListener("change",()=>{
  syncWordCount($(id).value);
  try {readCount();updateActions();scheduleDraft();if(state.cues.length)status("Word limit selected. Click Apply up to "+wordCount()+" words to regroup captions.");}
  catch(error){status(error.message,undefined,true);}
});
$("targetLanguage").addEventListener("change",updateActions);
$("translateEnabled").addEventListener("change",()=>show("translationOptions",$("translateEnabled").checked));
$("glowEnabled").addEventListener("change",()=>{show("bloomOptions",$("glowEnabled").checked);styleChanged();});
$("timingMode").addEventListener("change",()=>{show("customDurationOptions",selected("timingMode")!==0);styleChanged();});
$("autoTimeline").addEventListener("change",()=>{if(styleUpdateDepth)return;if(!$("autoTimeline").checked){clearTimeout(timelineTimer);timelineRevision++;state.applyTarget=null;}else scheduleTimeline();scheduleDraft();});
$("preset").addEventListener("change",()=>{if(styleUpdateDepth)return;const preset=state.presets[keys[selected("preset")]];if(preset){applyStyle(preset);styleChanged();}});
for (const id of ["fontSize","color","strokeColor","stroke","y","animationMs","bloom"]) $(id).addEventListener("input",styleChanged);
for (const event of ["input","change"]) $("minDuration").addEventListener(event,styleChanged);
for (const event of ["input","change"]) $("popOutIntensity").addEventListener(event,styleChanged);
$("exit").addEventListener("change",updateMotionOptions);
for (const id of ["font","entry","exit","uppercase","box","holdUntilNext","renderMode"]) $(id).addEventListener("change",styleChanged);
for (const id of ["language","preset","entry","exit"]) select(id,id==="exit" ? 1 : 0);
select("preset",0);select("entry",3);select("exit",3);
for(const [id,value] of [["fontSize",72],["color","#FFE65C"],["strokeColor","#101012"],["stroke",5],["y",80]]) $(id).value=String(value);
$("uppercase").checked=true;syncWordCount(12,"auto");renderPresetCards();setSubpage("style","text",["text","look","motion"]);
select("renderMode",0);select("timingMode",0);updateMotionOptions();createPalettes();
uxp.entrypoints.setup({panels:{legendaStudio:{show(){}}}});
async function initialize() {
  setBusy(true); setPage("style");
  try {
    const folder=await fs.getDataFolder();
    try {const file=await folder.getEntry("session-draft.json");restoreSession(JSON.parse(await file.read()));} catch (_) {}
    let saved=null;
    try {const file=await folder.getEntry("connection.json");saved=JSON.parse(await file.read());} catch (_) {}
    if (await window.LegendaCEP.ensureEngine()) await connect();
    else if (saved) await connectTo(saved,false);
  } catch (error) {state.connected=false;status("Start the engine and click Connect to resume.");}
  finally {await checkPremiere();setBusy(false);state.initialized=true;}
}
initialize().then(function(){window.LegendaStartup.done();},function(error){window.LegendaStartup.fail(error);});
