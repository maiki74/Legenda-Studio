// javascript · english-message.js · English status localization · Windows · CEP / Node
const original=require('./english-strings.json');
const messages=Object.fromEntries(Object.entries(original).map(([portuguese,english])=>[english,portuguese]));
Object.assign(messages,{
  'Engine connected · Whisper ready':'Motor conectado · Whisper pronto',
  'Engine connected · model not installed':'Motor conectado · modelo não instalado',
  'Connected. Select a clip on the timeline and click Transcribe selection.':'Conectado. Selecione um clipe na timeline para gerar legendas.',
  'Premiere scripting ready':'Comunicação com o Premiere pronta',
  'Premiere scripting unavailable':'Comunicação com o Premiere indisponível',
  'Premiere scripting bridge returned an error.':'O Premiere não respondeu ao teste de comunicação.',
  'Premiere did not respond to the scripting test.':'O Premiere não respondeu ao teste de comunicação.',
  'Local engine is not responding. Check the companion installation and click Connect.':'O motor não respondeu. Verifique a instalação e conecte novamente.',
  'Style preview updated. The animation appears on the timeline.':'Prévia atualizada. A animação aparece na timeline.',
  'Start the engine and click Connect to resume.':'Inicie o motor e clique em Conectar.',
  'Open a project and a sequence on the timeline.':'Abra um projeto e uma sequência na timeline.',
  'Select a speech clip on the timeline.':'Selecione um clipe com voz na timeline.'
});
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const matcher=new RegExp(Object.keys(messages).sort((a,b)=>b.length-a.length).map(escape).join('|'),'g');
function english(value){return String(value).replace(matcher,key=>messages[key]);}
function languageLabel(code,fallback){
  try {return new Intl.DisplayNames(['pt-BR'],{type:'language'}).of(code)+' ('+code+')';}
  catch(_){return english(fallback);}
}
module.exports={english,languageLabel};
