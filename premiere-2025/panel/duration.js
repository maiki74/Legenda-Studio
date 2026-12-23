// javascript · duration.js · decimal seconds input · Windows · UXP / Node
function parseSeconds(value) {
  const text=String(value).trim();
  if(!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text))return NaN;
  const seconds=Number(text.replace(",","."));
  return Number.isFinite(seconds) && seconds>=0 && seconds<=10 ? seconds : NaN;
}
module.exports={parseSeconds};
