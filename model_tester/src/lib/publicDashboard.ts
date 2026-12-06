import type { RunView } from './runArchive';

/**
 * The publishable dashboard: `index.html` + `runs.json`.
 *
 * Constraints that shaped it, in order of how much they mattered:
 *
 * 1. **No dependencies, no CDN, no build step.** The output is meant to be
 *    dropped on GitHub Pages, a Netlify drop zone or any static host and still
 *    work in five years. Every byte it needs is in the two files — the charts
 *    are hand-rolled SVG rather than a chart library, because a CDN script tag
 *    is a dependency on someone else's uptime.
 * 2. **Read-only, results only.** No config panel, no LM Studio, no way to
 *    start anything. What is published is evidence, not a tool.
 * 3. **Everything precomputed.** The page has no validators, so scores,
 *    criteria and pass counts are in the data. It renders, it does not judge.
 * 4. **The caveats travel with the numbers.** Partial runs, uncontrolled
 *    parameters, sampling instead of deterministic decoding, and mismatched
 *    suite fingerprints are all rendered as badges — the same ones the app
 *    shows. A published number without them is worse than no number.
 */

export const DASHBOARD_FORMAT = 'lmstudio-benchmark-dashboard';

export interface DashboardData {
  format: typeof DASHBOARD_FORMAT;
  version: 1;
  generatedAt: string;
  title: string;
  subtitle?: string;
  runs: RunView[];
}

export function buildDashboardData(
  runs: RunView[],
  options: { title?: string; subtitle?: string } = {},
): DashboardData {
  return {
    format: DASHBOARD_FORMAT,
    version: 1,
    generatedAt: new Date().toISOString(),
    title: options.title ?? 'LM Studio · helyi benchmark',
    subtitle: options.subtitle,
    runs: [...runs].sort((a, b) => b.finishedAt.localeCompare(a.finishedAt)),
  };
}

/* --------------------------------------------------------------- styles --- */

const CSS = `
:root{
  --bg:#020617; --card:#0f172a; --card2:#0b1222; --border:#1e293b; --line:#172033;
  --text:#e2e8f0; --bright:#f8fafc; --muted:#94a3b8; --dim:#8391a8; --faint:#7d8ba3;
  --a:#818cf8; --b:#34d399; --warn:#fbbf24; --bad:#f87171; --good:#34d399;
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);
  font:clamp(14.5px, 13.5px + 0.25vw, 17px)/1.55 ui-sans-serif,system-ui,"Segoe UI",Roboto,Arial,sans-serif;
  -webkit-font-smoothing:antialiased}
.wrap{max-width:1240px;margin:0 auto;padding:28px 20px 64px}
@media(max-width:640px){
  .wrap{padding:16px 12px 48px}
  .card{padding:14px;border-radius:12px}
  td,th{padding:7px 6px}
  .spacer{margin-left:0;width:100%}
  input[type=search]{min-width:0;width:100%}
}
a{color:var(--a)}
h1{font-size:22px;margin:0;letter-spacing:-.01em;color:var(--bright)}
h2{font-size:17px;margin:0 0 12px;color:var(--bright)}
h3{font-size:14.5px;margin:0 0 8px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}
.sub{color:var(--dim);font-size:14.5px;margin-top:4px}
.card{background:rgba(15,23,42,.6);border:1px solid var(--border);border-radius:16px;padding:20px;margin-bottom:20px}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.row{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.spacer{margin-left:auto}
.btn{background:transparent;border:1px solid var(--border);color:var(--muted);border-radius:8px;
  padding:6px 10px;font-size:13.5px;cursor:pointer;font-family:inherit}
.btn:hover{border-color:var(--faint);color:var(--text)}
.btn.on{border-color:rgba(129,140,248,.4);background:rgba(129,140,248,.1);color:#c7d2fe}
input[type=search]{background:var(--card);border:1px solid var(--border);border-radius:8px;
  color:var(--text);padding:7px 10px;font-size:13.5px;min-width:220px;font-family:inherit}
input[type=search]::placeholder{color:var(--faint)}
select{background:var(--card);border:1px solid var(--border);border-radius:8px;color:var(--text);
  padding:6px 10px;font-size:13.5px;font-family:ui-monospace,monospace;cursor:pointer}
table{width:100%;border-collapse:collapse}
th{font-size:11.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--dim);
  text-align:left;padding:8px 10px;border-bottom:1px solid var(--border);font-weight:600}
td{padding:9px 10px;border-bottom:1px solid var(--line);font-size:14.5px;vertical-align:top}
tr:last-child td{border-bottom:0}
tr.clickable:hover{background:rgba(30,41,59,.35)}
.scroll{overflow-x:auto}
.badge{display:inline-flex;align-items:center;gap:4px;border-radius:6px;padding:2px 7px;
  font-size:12px;line-height:1.6;white-space:nowrap}
.badge.warn{background:rgba(251,191,36,.15);color:#fcd34d}
.badge.bad{background:rgba(248,113,113,.15);color:#fca5a5}
.badge.ok{background:rgba(52,211,153,.15);color:#6ee7b7}
.badge.grey{background:rgba(30,41,59,.9);color:var(--muted)}
.dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.dot.a{background:var(--a)} .dot.b{background:var(--b)}
.ca{color:var(--a)} .cb{color:var(--b)}
.dim{color:var(--dim)} .faint{color:var(--faint)} .muted{color:var(--muted)}
.good{color:var(--good)} .warnc{color:var(--warn)} .bad{color:var(--bad)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
.tile{background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:14px}
.catrow{display:grid;grid-template-columns:150px 1fr 1fr;gap:10px;align-items:center;padding:6px 0;border-top:1px solid var(--border)}
.catrow.one{grid-template-columns:150px 1fr}
.dgrid.one{grid-template-columns:minmax(120px,1.3fr) 1fr}
.catbar{position:relative;height:18px;background:#0f172a;border-radius:5px;overflow:hidden}
.catbar>i{position:absolute;left:0;top:0;bottom:0;border-radius:5px}
/* display:block: as an inline box the label sat on the card's 26px line and its lower
   half was clipped by the 18px bar. */
.catbar>span{position:relative;display:block;font-size:11.5px;padding-left:6px;line-height:18px;font-family:monospace;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tile .lbl{font-size:11.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--dim)}
.tile .hint{font-size:12px;color:var(--faint);margin-top:2px;line-height:1.35}
.tile .v{font-family:ui-monospace,monospace;font-size:clamp(19px,17px + 0.4vw,24px);margin-top:10px;display:flex;
  align-items:center;gap:8px}
.tile .v:has(.note){align-items:flex-start}
.tile .v:has(.note) .dot{margin-top:.5em}
.tile .v .note{display:block;font:12.5px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--faint);margin-top:2px}
.notice{border-radius:12px;padding:12px 14px;font-size:13.5px;line-height:1.55;margin-bottom:16px}
.notice.warn{border:1px solid rgba(251,191,36,.3);background:rgba(251,191,36,.07);color:#fde68a}
.notice.info{border:1px solid rgba(129,140,248,.25);background:rgba(129,140,248,.06);color:#c7d2fe}
details{border:1px solid var(--border);border-radius:10px;background:var(--card2);margin-top:8px}
summary{cursor:pointer;padding:8px 12px;font-size:13.5px;color:var(--muted);list-style:none}
summary::-webkit-details-marker{display:none}
summary:before{content:"▸ ";color:var(--faint)}
details[open] summary:before{content:"▾ "}
details[open] summary{border-bottom:1px solid var(--border);color:var(--text)}
pre{margin:0;padding:12px;font-family:ui-monospace,monospace;font-size:12.5px;line-height:1.6;
  white-space:pre-wrap;word-break:break-word;color:var(--muted);max-height:520px;overflow:auto}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
@media(max-width:820px){.grid2{grid-template-columns:1fr}}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.decision{border-color:rgba(129,140,248,.35)}
.dgrid{display:grid;grid-template-columns:minmax(120px,1.3fr) 1fr 1fr;gap:10px 14px;align-items:start}
.dgrid .hd{font-size:12.5px;word-break:break-all}
.dgrid .why{font-size:12.5px;color:var(--faint);margin-top:3px;line-height:1.4}
/* Phones: the decision-maker opens this from a chat link, on a phone. The run
   table becomes one card per run instead of a 900px-wide table to pan across. */
@media(max-width:640px){
  table.runs thead{display:none}
  table.runs tr{display:grid;grid-template-columns:28px 1fr 1fr;gap:4px 12px;padding:10px 0;border-bottom:1px solid var(--line)}
  table.runs td{border:0;padding:2px 0}
  table.runs td:first-child{grid-row:span 4}
  table.runs td[data-l]:before{content:attr(data-l);display:block;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--dim)}
  .catrow{grid-template-columns:1fr 1fr}
  .catrow.one{grid-template-columns:1fr}
  .dgrid.one{grid-template-columns:1fr}
  .catrow>span:first-child{grid-column:1/-1}
  .dgrid{grid-template-columns:1fr 1fr}
  .dgrid .name{grid-column:1/-1;margin-top:6px}
  .dgrid .corner{display:none}
}
.crit{width:100%;font-size:13.5px;margin-top:6px}
.crit td{padding:5px 8px;border-bottom:1px solid var(--line)}
.chart{background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:12px}
.chart svg{display:block;width:100%;height:150px}
footer{margin-top:36px;padding-top:16px;border-top:1px solid var(--line);
  font-size:12.5px;color:var(--faint);line-height:1.7}
`;

/* ----------------------------------------------------------------- script --- */

/*
 * Written without template literals on purpose: this whole string is itself
 * inside a TypeScript template literal, and nesting backticks here would mean
 * escaping every one of them for the rest of the file. Concatenation is uglier
 * and unambiguous, which is the right trade for generated code.
 */
const SCRIPT = `
var S={data:null,filter:'all',q:'',sel:[],open:null,model:null};

function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function num(v,d){d=d||0;if(v==null||!isFinite(v))return '—';
  return Number(v).toLocaleString('hu-HU',{minimumFractionDigits:d,maximumFractionDigits:d});}
/* Seconds per usable answer: all request time over the successful answers.
   Runs exported before the field existed carry what it is made of. */
function usableOf(s){
  if(s.usableSec!==undefined)return s.usableSec;
  return s.successes>0?s.totalDurationSec/s.successes:null;
}
function secs(v){return v==null?'—':num(v,v>=10?1:2)+' mp';}
function when(s){return new Date(s).toLocaleString('hu-HU');}
function day(s){return new Date(s).toLocaleDateString('hu-HU',{month:'short',day:'numeric'});}
/* Only the A model ran: one column everywhere, no comparison. Exports from
   before the field existed are recognised by their empty B model. */
function one(r){return !!r.single||!r.B.model;}
function runById(id){for(var i=0;i<S.data.runs.length;i++){if(S.data.runs[i].id===id)return S.data.runs[i];}return null;}

var CATS={format:['Utasításkövetés','#38bdf8'],data:['Adatfeldolgozás','#a78bfa'],
  language:['Magyar nyelv','#fb7185'],safety:['Biztonság','#fbbf24'],
  grounding:['Megalapozottság','#34d399'],code:['Kódgenerálás','#818cf8'],
  qa:['QA szaktudás','#2dd4bf']};
function catChip(c){
  var m=CATS[c];if(!m)return '';
  return '<span class="badge" style="background:'+m[1]+'22;color:'+m[1]+'">'+m[0]+'</span>';
}

function flags(r){
  var out=[];
  if(r.skipped&&r.skipped.length)out.push('<span class="badge warn" title="Kihagyva: '+esc(r.skipped.join(', '))+'">részleges '+(r.suiteSize-r.skipped.length)+'/'+r.suiteSize+'</span>');
  if(!r.controlled)out.push('<span class="badge warn" title="A két slot eltérő paraméterekkel futott">eltérő paraméterek</span>');
  if(!r.deterministic)out.push('<span class="badge grey" title="temperature > 0 — a mintavétel is hozzáad a szóráshoz">mintavételes</span>');
  var fails=(r.A.failures||0)+(r.B.failures||0);
  if(fails)out.push('<span class="badge bad">'+fails+' hibás kérés</span>');
  out.push('<span class="badge grey mono" title="A feladatkészlet ujjlenyomata">'+esc(r.suiteFingerprint)+'</span>');
  return out.join(' ');
}

function scoreCls(pct){return pct>=90?'good':(pct>=60?'warnc':'bad');}

/* ------------------------------------------------------------------ list - */

function listHtml(){
  var runs=S.data.runs.filter(function(r){
    if(S.filter==='complete'&&r.skipped.length)return false;
    if(S.filter==='partial'&&!r.skipped.length)return false;
    if(S.filter==='controlled'&&!r.controlled)return false;
    if(!S.q)return true;
    var q=S.q.toLowerCase();
    return r.A.model.toLowerCase().indexOf(q)>=0||(r.B.model||'').toLowerCase().indexOf(q)>=0
      ||String(r.note||'').toLowerCase().indexOf(q)>=0;
  });

  var fs=[['all','Mind'],['complete','Teljes'],['partial','Részleges'],['controlled','Kontrollált']];
  var h='<div class="card"><div class="row" style="margin-bottom:14px">';
  h+='<h2 style="margin:0">Futások</h2>';
  h+='<span class="dim mono" style="font-size:13.5px">'+runs.length+' / '+S.data.runs.length+'</span>';
  for(var i=0;i<fs.length;i++){
    h+='<button class="btn'+(S.filter===fs[i][0]?' on':'')+'" data-act="filter" data-v="'+fs[i][0]+'">'+fs[i][1]+'</button>';
  }
  h+='<input type="search" class="spacer" placeholder="Keresés modellnévben…" data-act="q" value="'+esc(S.q)+'">';
  h+='</div>';

  if(!runs.length){h+='<p class="dim" style="padding:24px 0;text-align:center">Erre a szűrésre nincs találat.</p></div>';return h;}

  h+='<div class="scroll"><table class="runs"><thead><tr><th style="width:28px"><span class="sr">Kijelölés</span></th><th>Időpont</th><th>Modellek</th>'
   +'<th>Minőség</th><th>Sebesség</th><th>Válaszidő</th><th>Token</th><th>Jelzések</th></tr></thead><tbody>';
  for(var j=0;j<runs.length;j++){
    var r=runs[j];
    var on=S.sel.indexOf(r.id)>=0;
    var o=one(r);
    var second=function(html){return o?'':'<br>'+html;};
    h+='<tr class="clickable"'+(on?' style="background:rgba(129,140,248,.06)"':'')+'>'
     +'<td><input type="checkbox" data-act="sel" data-id="'+r.id+'"'+(on?' checked':'')+' title="Kijelölés összevetéshez" aria-label="Kijelölés összevetéshez: '+esc(r.A.model)+(o?'':' vs '+esc(r.B.model))+'"></td>'
     +'<td data-l="Időpont" data-act="open" data-id="'+r.id+'" style="cursor:pointer"><span class="mono" style="font-size:13.5px">'+when(r.finishedAt)+'</span>'
     +(r.note?'<br><span class="faint" style="font-size:12.5px;font-style:italic">'+esc(r.note)+'</span>':'')+'</td>'
     +'<td data-l="Modellek" data-act="open" data-id="'+r.id+'" style="cursor:pointer"><span class="mono ca" style="font-size:13.5px">'+esc(r.A.model)+'</span><br>'
     +(o?'<span class="faint" style="font-size:12.5px">egymodelles mérés</span>':'<span class="mono cb" style="font-size:13.5px">'+esc(r.B.model)+'</span>')+'</td>'
     +'<td data-l="Minőség" class="mono" style="font-size:13.5px"><span class="'+scoreCls(r.A.score.pct)+'">'+num(r.A.score.pct)+'%</span> <span class="faint">'+r.A.score.earned+'/'+r.A.score.possible+'</span>'
     +second('<span class="'+scoreCls(r.B.score.pct)+'">'+num(r.B.score.pct)+'%</span> <span class="faint">'+r.B.score.earned+'/'+r.B.score.possible+'</span>')+'</td>'
     +'<td data-l="Sebesség" class="mono muted" style="font-size:13.5px">'+num(r.A.tokensPerSecond,1)+second(num(r.B.tokensPerSecond,1))+'</td>'
     +'<td data-l="Válaszidő" class="mono muted" style="font-size:13.5px">'+num(r.A.medianDurationSec,2)+' mp'+second(num(r.B.medianDurationSec,2)+' mp')+'</td>'
     +'<td data-l="Token" class="mono muted" style="font-size:13.5px">'+num(r.A.totalCompletionTokens)+second(num(r.B.totalCompletionTokens))+'</td>'
     +'<td data-l="Jelzések">'+flags(r)+'</td></tr>';
  }
  h+='</tbody></table></div></div>';
  return h;
}

/* ------------------------------------------------------------ comparison - */

function cmpHtml(){
  if(S.sel.length!==2)return '';
  var a=runById(S.sel[0]),b=runById(S.sel[1]);
  if(!a||!b)return '';
  var e=a.finishedAt<=b.finishedAt?a:b, l=a.finishedAt<=b.finishedAt?b:a;

  /* Paired by model, not by slot: when A and B swapped places between the two
     runs, the slot-wise table compared two different models and called it a change. */
  var pairs=[];
  ['A','B'].forEach(function(to){
    var m=l[to].model;if(!m)return;
    var other=to==='A'?'B':'A';
    var from=e[to].model===m?to:(e[other].model===m?other:null);
    if(from&&!pairs.some(function(p){return p.from===from;}))pairs.push({model:m,from:from,to:to});
  });
  var all=[e.A.model,e.B.model,l.A.model,l.B.model].filter(function(x,i,arr){return x&&arr.indexOf(x)===i;});
  var unmatched=all.filter(function(m){return !pairs.some(function(p){return p.model===m;});});
  var rows=[];
  pairs.forEach(function(p){
    var x=e[p.from],y=l[p.to];
    rows.push([esc(p.model)+' — minőség',x.score.pct,y.score.pct,true,'%',0]);
    rows.push([esc(p.model)+' — sebesség',x.tokensPerSecond,y.tokensPerSecond,true,'t/mp',1]);
    rows.push([esc(p.model)+' — válaszidő',x.medianDurationSec,y.medianDurationSec,false,'mp',2]);
    rows.push([esc(p.model)+' — token',x.totalCompletionTokens,y.totalCompletionTokens,false,'db',0]);
  });

  var h='<div class="card"><div class="row" style="margin-bottom:12px"><h2 style="margin:0">Két futás összevetése</h2>'
   +'<button class="btn spacer" data-act="clearsel">Kijelölés törlése</button></div>';

  if(e.suiteFingerprint!==l.suiteFingerprint){
    h+='<div class="notice warn"><b>A két futás nem ugyanazzal a feladatkészlettel készült</b> ('
     +esc(e.suiteFingerprint)+' vs '+esc(l.suiteFingerprint)+'). A pontszámok különbsége ilyenkor '
     +'a tesztekről is szól, nem csak a modellekről — következtetést ne vonj le belőle.</div>';
  }
  if(unmatched.length){
    h+='<div class="notice warn"><b>Nem ugyanazokat a modelleket mérte a két futás.</b> '
     +(pairs.length?'Az alábbi sorok csak a mindkettőben szereplő modell(eke)t vetik össze; ':'Közös modell nélkül nincs mit összevetni; ')
     +'csak az egyikben szerepel: <span class="mono">'+esc(unmatched.join(', '))+'</span>.</div>';
  }

  h+='<div class="grid2" style="margin-bottom:14px">';
  h+='<div class="tile"><div class="lbl">Korábbi</div><div class="mono" style="font-size:13.5px;margin-top:6px">'+when(e.finishedAt)+'</div>'
   +'<div class="mono ca" style="font-size:13.5px">'+esc(e.A.model)+'</div>'+(e.B.model?'<div class="mono cb" style="font-size:13.5px">'+esc(e.B.model)+'</div>':'<div class="faint" style="font-size:12.5px">egymodelles mérés</div>')+'</div>';
  h+='<div class="tile"><div class="lbl">Későbbi</div><div class="mono" style="font-size:13.5px;margin-top:6px">'+when(l.finishedAt)+'</div>'
   +'<div class="mono ca" style="font-size:13.5px">'+esc(l.A.model)+'</div>'+(l.B.model?'<div class="mono cb" style="font-size:13.5px">'+esc(l.B.model)+'</div>':'<div class="faint" style="font-size:12.5px">egymodelles mérés</div>')+'</div>';
  h+='</div>';

  h+='<div class="scroll"><table><thead><tr><th>Mérőszám</th><th style="text-align:right">Korábbi</th>'
   +'<th style="text-align:right">Későbbi</th><th style="text-align:right">Változás</th></tr></thead><tbody>';
  for(var i=0;i<rows.length;i++){
    var lb=rows[i][0],f=rows[i][1],t=rows[i][2],hib=rows[i][3],u=rows[i][4],d=rows[i][5];
    var dl=t-f, pc=f?((t-f)/f)*100:0;
    var meaningful=Math.abs(pc)>=2;
    var better=hib?dl>0:dl<0;
    var cls=!meaningful?'faint':(better?'good':'bad');
    h+='<tr><td>'+lb+'</td>'
     +'<td class="mono dim" style="text-align:right">'+num(f,d)+' '+u+'</td>'
     +'<td class="mono" style="text-align:right">'+num(t,d)+' '+u+'</td>'
     +'<td class="mono '+cls+'" style="text-align:right">'+(dl>0?'+':'')+num(dl,d)
     +' <span class="faint">('+(pc>0?'+':'')+num(pc)+'%)</span></td></tr>';
  }
  h+='</tbody></table></div>';
  h+='<p class="faint" style="font-size:12.5px;margin:12px 0 0">A 2%-nál kisebb elmozdulás szürkén marad: '
   +'két futás között ennyi ingadozás akkor is előfordul, ha semmi nem változott.</p>';
  h+='</div>';
  return h;
}

/* ----------------------------------------------------------------- trend - */

function models(){
  var c={};
  for(var i=0;i<S.data.runs.length;i++){var r=S.data.runs[i];
    c[r.A.model]=(c[r.A.model]||0)+1;if(r.B.model)c[r.B.model]=(c[r.B.model]||0)+1;}
  return Object.keys(c).sort(function(a,b){return c[b]-c[a];});
}

function trend(model){
  var pts=[];
  for(var i=0;i<S.data.runs.length;i++){
    var r=S.data.runs[i];
    var s=r.A.model===model?'A':(r.B.model===model?'B':null);
    if(!s)continue;
    pts.push({t:r.finishedAt,label:day(r.finishedAt),q:r[s].score.pct,
      tps:r[s].tokensPerSecond,tok:r[s].totalCompletionTokens,fp:r.suiteFingerprint});
  }
  return pts.sort(function(a,b){return a.t<b.t?-1:1;});
}

function spark(pts,key,colour,unit,digits){
  var W=320,H=150,P=30,B=22;
  var vals=pts.map(function(p){return p[key];});
  var mn=Math.min.apply(null,vals),mx=Math.max.apply(null,vals);
  if(mn===mx){mn=mn-1;mx=mx+1;}
  var x=function(i){return P+(i*(W-P-8))/Math.max(1,pts.length-1);};
  var y=function(v){return 8+((mx-v)/(mx-mn))*(H-B-16);};
  var d='';for(var i=0;i<pts.length;i++){d+=(i?' L':'M')+x(i).toFixed(1)+' '+y(vals[i]).toFixed(1);}
  var s='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none">';
  for(var g=0;g<=2;g++){
    var gy=8+(g*(H-B-16))/2;
    s+='<line x1="'+P+'" y1="'+gy+'" x2="'+(W-8)+'" y2="'+gy+'" stroke="#172033" stroke-width="1"/>';
    s+='<text x="2" y="'+(gy+3)+'" fill="#475569" font-size="9.5" font-family="monospace">'+num(mx-(g*(mx-mn))/2,digits)+'</text>';
  }
  s+='<path d="'+d+'" fill="none" stroke="'+colour+'" stroke-width="2" stroke-linejoin="round"/>';
  for(var k=0;k<pts.length;k++){
    s+='<circle cx="'+x(k).toFixed(1)+'" cy="'+y(vals[k]).toFixed(1)+'" r="3" fill="'+colour+'"><title>'
     +esc(pts[k].label)+': '+num(vals[k],digits)+' '+unit+'</title></circle>';
    if(pts.length<=10||k%2===0){
      s+='<text x="'+x(k).toFixed(1)+'" y="'+(H-6)+'" fill="#475569" font-size="9.5" text-anchor="middle" font-family="monospace">'+esc(pts[k].label)+'</text>';
    }
  }
  s+='</svg>';
  return s;
}

function trendHtml(){
  var ms=models();
  if(!ms.length)return '';
  var m=S.model&&ms.indexOf(S.model)>=0?S.model:ms[0];
  var pts=trend(m);

  var h='<div class="card"><div class="row" style="margin-bottom:12px"><h2 style="margin:0">Időbeli alakulás</h2>'
   +'<select data-act="model" aria-label="Modell az időbeli alakuláshoz">';
  for(var i=0;i<ms.length;i++){h+='<option'+(ms[i]===m?' selected':'')+'>'+esc(ms[i])+'</option>';}
  h+='</select><span class="faint mono" style="font-size:13.5px">'+pts.length+' futás</span></div>';

  if(pts.length<2){
    /* Say the actual rule, and show the per-model counts. "One run for this
       model" left the real condition unsaid: the line joins runs, so the same
       model name has to appear in at least two of them. Two runs of two
       different model pairs draw nothing, which looks like a broken page. */
    h+='<div class="tile"><p class="muted" style="font-size:13.5px;margin:0">Ehhez a modellhez '
     +(pts.length?'egyetlen tárolt futás van':'nincs tárolt futás')+'. A trendhez <b>ugyanannak a '
     +'modellnévnek legalább két futásban</b> szerepelnie kell — a vonal futásokat köt össze, nem modelleket.</p>'
     +'<ul style="margin:8px 0 0;padding-left:18px">';
    var any=false;
    for(var k=0;k<ms.length;k++){
      var c=trend(ms[k]).length; if(c>=2)any=true;
      h+='<li class="mono '+(c>=2?'good':'faint')+'" style="font-size:12.5px">'+esc(ms[k])+': '+c+' futás</li>';
    }
    h+='</ul>';
    if(any)h+='<p class="faint" style="font-size:12.5px;margin:8px 0 0">A zölddel jelölt modellhez már van trend — válaszd ki fent.</p>';
    h+='</div></div>';
    return h;
  }

  var fps={};for(var j=0;j<pts.length;j++){fps[pts[j].fp]=1;}
  if(Object.keys(fps).length>1){
    h+='<div class="notice warn"><b>A vonal két különböző feladatkészletet fog össze</b> ('
     +esc(Object.keys(fps).join(', '))+'). A minőség-görbe töréspontja ilyenkor lehet a tesztek '
     +'változása is, nem a modellé — a sebesség és a token-számok viszont továbbra is összevethetők.</div>';
  }

  h+='<div class="tiles">';
  h+='<div class="chart"><h3>Minőség (%)</h3>'+spark(pts,'q','#818cf8','%',0)+'</div>';
  h+='<div class="chart"><h3>Sebesség (t/mp)</h3>'+spark(pts,'tps','#34d399','t/mp',1)+'</div>';
  h+='<div class="chart"><h3>Generált token</h3>'+spark(pts,'tok','#fbbf24','db',0)+'</div>';
  h+='</div>';
  h+='<p class="faint" style="font-size:12.5px;margin:12px 0 0">A pontok a futások időrendjében állnak, '
   +'nem egyenletes időskálán — két szomszédos pont között eltelhetett egy óra vagy egy hónap.</p>';
  h+='</div>';
  return h;
}

/* ----------------------------------------------------------- performance - */

/* Two bars, one per model. Same shape as the app's speed and latency charts. */
function twoBar(a,b,unit,digits,lowerBetter,names){
  /* T leaves room above the taller bar for its value label, which used to be
     cut off at the top edge. */
  var W=320,H=170,L=46,B=26,T=22;
  var vals=b==null?[a]:[a,b];
  var mx=Math.max.apply(null,vals.concat([0]))||1;
  var y=function(v){return T+(1-v/mx)*(H-B-T);};
  var s='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none">';
  for(var g=0;g<=2;g++){
    var gy=T+(g*(H-B-T))/2;
    s+='<line x1="'+L+'" y1="'+gy+'" x2="'+(W-8)+'" y2="'+gy+'" stroke="#172033"/>';
    s+='<text x="2" y="'+(gy+3)+'" fill="#8391a8" font-size="9.5" font-family="monospace">'+num(mx-(g*mx)/2,digits)+'</text>';
  }
  var bw=(W-L-24)/2-26;
  var cols=['#818cf8','#34d399'];
  vals.forEach(function(v,i){
    var x=L+16+i*((W-L-24)/2);
    s+='<rect x="'+x+'" y="'+y(v).toFixed(1)+'" width="'+bw+'" height="'+Math.max(0,H-B-y(v)).toFixed(1)
     +'" fill="'+cols[i]+'" rx="3"><title>'+num(v,digits)+' '+unit+'</title></rect>';
    /* The model's name under its bar, not „A modell” — the reader of this page
       never saw the slots. */
    var nm=names?names[i]:(i?'B':'A')+' modell';
    s+='<text x="'+(x+bw/2)+'" y="'+(H-10)+'" fill="#94a3b8" font-size="10.5" text-anchor="middle">'
     +esc(nm.length>20?nm.slice(0,19)+'…':nm)+'</text>';
    s+='<text x="'+(x+bw/2)+'" y="'+(y(v)-4).toFixed(1)+'" fill="'+cols[i]
     +'" font-size="10.5" text-anchor="middle" font-family="monospace">'+num(v,digits)+'</text>';
  });
  s+='</svg>';
  return s;
}

/* Grouped bars: one pair per test. The app's "Válaszidő tesztenként" chart. */
function groupedBars(rows,unit,digits){
  var W=900,H=240,L=46,B=64,T=14;
  var mx=0;
  for(var i=0;i<rows.length;i++){mx=Math.max(mx,rows[i].a||0,rows[i].b||0);}
  if(mx<=0)mx=1;
  var y=function(v){return T+(1-v/mx)*(H-B-T);};
  var slot=(W-L-10)/Math.max(1,rows.length);
  var bw=Math.max(4,(slot-10)/2);
  var s='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none">';
  for(var g=0;g<=3;g++){
    var gy=T+(g*(H-B-T))/3;
    s+='<line x1="'+L+'" y1="'+gy+'" x2="'+(W-8)+'" y2="'+gy+'" stroke="#172033"/>';
    s+='<text x="2" y="'+(gy+3)+'" fill="#8391a8" font-size="9.5" font-family="monospace">'+num(mx-(g*mx)/3,digits)+'</text>';
  }
  for(var k=0;k<rows.length;k++){
    var x0=L+k*slot+5;
    [['a','#818cf8'],['b','#34d399']].forEach(function(p,i){
      if(rows[k][p[0]]==null)return;
      var v=rows[k][p[0]]||0;
      s+='<rect x="'+(x0+i*bw)+'" y="'+y(v).toFixed(1)+'" width="'+bw.toFixed(1)+'" height="'
       +Math.max(0,H-B-y(v)).toFixed(1)+'" fill="'+p[1]+'" rx="2"><title>'+esc(rows[k].label)+' — '
       +(i?'B':'A')+': '+num(v,digits)+' '+unit+'</title></rect>';
    });
    /* Rotated labels: nine test names never fit horizontally. */
    s+='<text transform="translate('+(x0+bw)+','+(H-B+12)+') rotate(-35)" fill="#94a3b8" font-size="9.5" text-anchor="end">'
     +esc(rows[k].label.length>18?rows[k].label.slice(0,17)+'…':rows[k].label)+'</text>';
  }
  s+='</svg>';
  return s;
}

/* „2,4-szer”, „18%-kal” — the same wording as the app's verdict tiles. */
function szor(v){
  var d=v.replace(/\D/g,''),l=d.charAt(d.length-1)||'0';
  var one={'1':'szer','2':'szer','3':'szor','4':'szer','5':'ször','6':'szor','7':'szer','8':'szor','9':'szer'};
  if(l!=='0')return one[l];
  var t=d.replace(/^0+/,'');
  if(/000$/.test(t))return 'szer';
  if(/00$/.test(t))return 'szor';
  var ten={'1':'szer','2':'szor','3':'szor','4':'szer','5':'szer','6':'szor','7':'szer','8':'szor','9':'szer'};
  return ten[t.charAt(t.length-2)]||'szor';
}
function factorText(f){
  if(f>=1.5){var s=num(f,f>=10?0:1);return s+'-'+szor(s);}
  return num((f-1)*100,0)+'%-kal';
}

function h2hRow(label,a,b,unit,digits,higherBetter){
  /* One base for every row — the better value against the worse — where the
     old badge swapped its base from row to row. */
  var lo=Math.min(a,b),factor=lo>0?Math.max(a,b)/lo:0;
  var winner=a===b?null:((higherBetter?a>b:a<b)?'A':'B');
  var badge=winner
    ?'<span class="badge '+(winner==='A'?'':'ok')+'" style="'+(winner==='A'?'background:rgba(129,140,248,.15);color:#c7d2fe':'')+'">'
      +winner+(factor?' '+factorText(factor)+' jobb':' jobb')+'</span>'
    :'<span class="badge grey">azonos</span>';
  return '<tr><td class="dim" style="font-size:13.5px">'+label+'</td>'
   +'<td class="mono '+(winner==='A'?'ca':'dim')+'" style="text-align:right;font-size:13.5px">'+num(a,digits)+' '+unit+'</td>'
   +'<td class="faint" style="text-align:center;font-size:12.5px">vs</td>'
   +'<td class="mono '+(winner==='B'?'cb':'dim')+'" style="text-align:right;font-size:13.5px">'+num(b,digits)+' '+unit+'</td>'
   +'<td style="text-align:right">'+badge+'</td></tr>';
}

function perfHtml(r){
  var A=r.A,B=r.B;
  if(one(r))return perfOneHtml(r);
  var gap=B.tokensPerSecond?Math.abs(((A.tokensPerSecond-B.tokensPerSecond)/B.tokensPerSecond)*100):0;
  var noise=Math.max(A.tpsSpreadPct||0,B.tpsSpreadPct||0);
  var meaningful=gap>noise*2&&gap>=2;

  var h='<div class="card"><h2>Sebesség és válaszidő</h2>';

  h+='<div class="notice '+(meaningful?'info':'warn')+'">'
   +(meaningful
     ? 'A '+num(gap,1)+'%-os sebességkülönbség nagyobb, mint a futások közti '+num(noise,1)
       +'%-os szórás ('+r.config.repeats+' futás tesztenként) — ez valódi különbségnek tűnik.'
     : 'A sebességkülönbség '+num(gap,1)+'%, miközben ugyanaz a modell '+num(noise,1)
       +'%-ot ingadozik futásról futásra. Ez a zajon belül van — ne olvass ki belőle győztest.')
   +'</div>';

  h+='<div class="grid2">';
  h+='<div class="chart"><h3>Generálási sebesség</h3><p class="hint" style="font-size:12px;color:var(--faint);margin:-4px 0 6px">'
   +'Medián token/mp tesztenként. Több a jobb.</p>'+twoBar(A.tokensPerSecond,B.tokensPerSecond,'t/mp',1,false,[A.model,B.model])+'</div>';
  h+='<div class="chart"><h3>Válaszidő</h3><p class="hint" style="font-size:12px;color:var(--faint);margin:-4px 0 6px">'
   +'Medián válaszidő másodpercben. Kevesebb a jobb.</p>'+twoBar(A.medianDurationSec,B.medianDurationSec,'mp',2,true,[A.model,B.model])+'</div>';
  h+='</div>';

  var rows=[];
  for(var i=0;i<r.tests.length;i++){
    var t=r.tests[i];
    rows.push({label:t.title,a:t.A?t.A.medianDurationSec:0,b:t.B?t.B.medianDurationSec:0});
  }
  h+='<div class="chart" style="margin-top:14px"><h3>Válaszidő tesztenként</h3>'
   +'<p class="hint" style="font-size:12px;color:var(--faint);margin:-4px 0 6px">Medián másodperc tesztenként — hol ment el az idő.</p>'
   +'<div style="overflow-x:auto"><div style="min-width:640px">'+groupedBars(rows,'mp',1)+'</div></div>'
   +'<p style="font-size:12px;color:var(--faint);margin:6px 0 0">'
   +'<span class="dot a" style="display:inline-block;margin-right:4px"></span>'+esc(A.model)
   +'<span class="dot b" style="display:inline-block;margin:0 4px 0 14px"></span>'+esc(B.model)+'</p></div>';

  h+='<h3 style="margin-top:18px">Fej-fej mellett</h3>';
  h+='<p class="faint mono" style="font-size:12.5px;margin:-4px 0 8px">'+esc(A.model)+' vs '+esc(B.model)+'</p>';
  h+='<div class="scroll"><table><tbody>';
  h+=h2hRow('Medián sebesség (t/mp)',A.tokensPerSecond,B.tokensPerSecond,'',1,true);
  h+=h2hRow('Medián válaszidő (csak sikeres)',A.medianDurationSec,B.medianDurationSec,'mp',2,false);
  var ua=usableOf(A),ub=usableOf(B);
  if(ua!=null&&ub!=null)h+=h2hRow('Idő / használható válasz',ua,ub,'mp',2,false);
  if(A.medianTtft!=null||B.medianTtft!=null)
    h+=h2hRow('Első token ideje',A.medianTtft||0,B.medianTtft||0,'mp',3,false);
  h+=h2hRow('Futások közti szórás',A.tpsSpreadPct,B.tpsSpreadPct,'%',2,false);
  h+=h2hRow('Teljes futásidő',A.totalDurationSec,B.totalDurationSec,'mp',1,false);
  h+=h2hRow('Generált tokenek',A.totalCompletionTokens,B.totalCompletionTokens,'',0,false);
  h+='<tr><td class="dim" style="font-size:13.5px">Sikeres kérés</td>'
   +'<td class="mono ca" style="text-align:right;font-size:13.5px">'+A.successes+'/'+A.runs+'</td>'
   +'<td class="faint" style="text-align:center;font-size:12.5px">vs</td>'
   +'<td class="mono cb" style="text-align:right;font-size:13.5px">'+B.successes+'/'+B.runs+'</td>'
   +'<td></td></tr>';
  h+='</tbody></table></div>';
  h+='</div>';
  return h;
}

/* One model: its own numbers, without a comparison to frame them. */
function perfOneHtml(r){
  var A=r.A;
  var h='<div class="card"><h2>Sebesség és válaszidő</h2><div class="grid2">';
  h+='<div class="chart"><h3>Generálási sebesség</h3>'+twoBar(A.tokensPerSecond,null,'t/mp',1,false,[A.model])+'</div>';
  h+='<div class="chart"><h3>Válaszidő</h3>'+twoBar(A.medianDurationSec,null,'mp',2,true,[A.model])+'</div>';
  h+='</div>';
  var rows=r.tests.map(function(t){return {label:t.title,a:t.A?t.A.medianDurationSec:0,b:null};});
  h+='<div class="chart" style="margin-top:14px"><h3>Válaszidő tesztenként</h3>'
   +'<div style="overflow-x:auto"><div style="min-width:640px">'+groupedBars(rows,'mp',1)+'</div></div></div>';
  h+='<div class="scroll" style="margin-top:14px"><table><tbody>';
  [['Medián sebesség',num(A.tokensPerSecond,1)+' t/mp'],['Medián válaszidő',num(A.medianDurationSec,2)+' mp'],
   ['Első token ideje',A.medianTtft!=null?num(A.medianTtft,3)+' mp':'—'],['Futások közti szórás',num(A.tpsSpreadPct,2)+'%'],
   ['Idő / használható válasz',secs(usableOf(A))],
   ['Teljes futásidő',num(A.totalDurationSec,1)+' mp'],['Generált tokenek',num(A.totalCompletionTokens)],
   ['Sikeres kérés',A.successes+'/'+A.runs]].forEach(function(x){
    h+='<tr><td class="dim" style="font-size:13.5px">'+x[0]+'</td><td class="mono ca" style="text-align:right;font-size:13.5px">'+x[1]+'</td></tr>';
  });
  h+='</tbody></table></div></div>';
  return h;
}

/* ---------------------------------------------------------------- detail - */

/* Points per category: the total hides what decides a choice. */
function categoryHtml(r){
  if(!r.categories||!r.categories.length)return '';
  var bar=function(s,col){
    var pct=s.possible?100*s.earned/s.possible:0;
    return '<div class="catbar"><i style="width:'+pct.toFixed(1)+'%;background:'+col+'55"></i>'
     +'<span>'+num(pct)+'% · '+num(s.earned)+'/'+s.possible+'</span></div>';
  };
  var h='<div class="card"><h2>Kategóriaprofil</h2>'
   +'<p class="faint" style="margin:0 0 8px">Melyik feladatcsoportban mennyit hozott '+(one(r)?'a modell':'a két modell')+'. '
   +'Egy tesztelőt támogató modellnél a QA-sor, egy ügyfélszolgálati routernél a Biztonság és az '
   +'Adatfeldolgozás számít — az összpontszám ezt elfedi.</p>'
   +'<div class="catrow'+(one(r)?' one':'')+'" style="border-top:0"><span></span><span class="mono"><span class="dot a"></span>'
   +esc(r.A.model)+'</span>'+(one(r)?'':'<span class="mono"><span class="dot b"></span>'+esc(r.B.model)+'</span>')+'</div>';
  r.categories.forEach(function(c){
    h+='<div class="catrow'+(one(r)?' one':'')+'"><span>'+catChip(c.key)+'</span>'+bar(c.A,'#818cf8')+(one(r)?'':bar(c.B,'#34d399'))+'</div>';
  });
  return h+'</div>';
}

function gateChip(s){
  var col=s==='GO'?'#34d399':(s==='NO-GO'?'#fb7185':'#94a3b8');
  return '<span class="badge" style="background:'+col+'22;color:'+col+';font-weight:600">'+esc(s)+'</span>';
}

/* The answer first: GO / NO-GO per use case, with the gates that failed named.
   Everything else on the page is the evidence behind this block. */
function decisionHtml(r){
  if(!r.gates||!r.gates.length)return '';
  var why=function(side){
    if(!side)return '';
    var bad=side.results.filter(function(x){return x.status==='fail';}).map(function(x){return x.label;});
    var miss=side.results.filter(function(x){return x.status==='missing';}).map(function(x){return x.label;});
    if(bad.length)return '<div class="why">bukott: '+esc(bad.join(', '))+'</div>';
    if(miss.length)return '<div class="why">nem futott: '+esc(miss.join(', '))+'</div>';
    return '';
  };
  var h='<div class="card decision" data-testid="decision"><h2>Döntés</h2>'
   +'<p class="faint" style="margin:0 0 12px;font-size:13.5px">Felhasználási esetenként, az előre rögzített minőségkapukból. '
   +'A kapuk részletei és a mért értékek lejjebb, a Minőségkapuk alatt.</p><div class="dgrid'+(one(r)?' one':'')+'">'
   +'<span class="corner"></span><span class="hd mono"><span class="dot a"></span> '+esc(r.A.model)+'</span>'
   +(one(r)?'':'<span class="hd mono"><span class="dot b"></span> '+esc(r.B.model)+'</span>');
  r.gates.forEach(function(g){
    h+='<span class="name"><b>'+esc(g.name)+'</b></span>'
     +'<span>'+(g.A?gateChip(g.A.status)+why(g.A):'—')+'</span>'
     +(one(r)?'':'<span>'+(g.B?gateChip(g.B.status)+why(g.B):'—')+'</span>');
  });
  return h+'</div></div>';
}

/* Quality gates: GO / NO-GO per use case, with every gate behind it. */
function gatesHtml(r){
  if(!r.gates||!r.gates.length)return '';
  var chip=gateChip;
  var mark=function(x){
    if(!x)return '<span class="faint">—</span>';
    var sym=x.status==='pass'?'✓':(x.status==='fail'?'✗':'–');
    var col=x.status==='pass'?'#34d399':(x.status==='fail'?'#fb7185':'#94a3b8');
    return '<span class="mono" style="color:'+col+'">'+sym+' '+esc(x.actual)+'</span>';
  };
  var h='<div class="card"><h2>Minőségkapuk</h2>'
   +'<p class="faint" style="margin:0 0 8px">Előre rögzített elfogadási feltételek felhasználási esetenként. '
   +'GO csak akkor, ha minden kapu teljesül; ha egy kapu tesztje nem futott, a profil nem dönthető.</p>'
   +'<div class="scroll"><table><thead><tr><th>Profil / kapu</th><th>'+esc(r.A.model)+'</th>'+(one(r)?'':'<th>'+esc(r.B.model)+'</th>')
   +'</tr></thead><tbody>';
  r.gates.forEach(function(g){
    h+='<tr class="gate-profile"><td><b>'+esc(g.name)+'</b></td><td>'+(g.A?chip(g.A.status):'—')+'</td>'
     +(one(r)?'':'<td>'+(g.B?chip(g.B.status):'—')+'</td>')+'</tr>';
    var rows=(g.A||g.B).results;
    rows.forEach(function(x,i){
      h+='<tr><td class="faint" style="padding-left:18px">'+esc(x.label)+'</td><td>'+mark(g.A&&g.A.results[i])
       +'</td>'+(one(r)?'':'<td>'+mark(g.B&&g.B.results[i])+'</td>')+'</tr>';
    });
  });
  return h+'</tbody></table></div></div>';
}

function tile(label,hint,av,bv,aWin,bWin){
  return '<div class="tile"><div class="lbl">'+label+'</div><div class="hint">'+hint+'</div>'
   +'<div class="v"><span class="dot a"></span><span class="'+(aWin||bv==null?'ca':'dim')+'">'+av+'</span></div>'
   +(bv==null?'':'<div class="v"><span class="dot b"></span><span class="'+(bWin?'cb':'dim')+'">'+bv+'</span></div>')+'</div>';
}

function critRows(sv){
  if(!sv)return '<span class="faint">nem futott</span>';
  var h='<table class="crit"><tbody>';
  for(var i=0;i<sv.criteria.length;i++){
    var c=sv.criteria[i];
    h+='<tr><td style="width:16px">'+(c.passed?'<span class="good">✓</span>':'<span class="bad">✗</span>')+'</td>'
     +'<td><b>'+esc(c.label)+'</b> <span class="faint mono">'+c.earned+'/'+c.points+'</span>'
     +(c.found?' <span class="dim">· '+esc(c.found)+'</span>':'')
     +'<br><span class="faint" style="font-size:12.5px">'+esc(c.rule)+'</span></td>'
     +'<td class="mono faint" style="text-align:right;white-space:nowrap">'+c.passedRuns+'/'+sv.runs+' futás</td></tr>';
  }
  h+='</tbody></table>';
  return h;
}

function respBlock(r,testId,slot){
  var rs=r.responses.filter(function(x){return x.testId===testId&&x.slot===slot;});
  if(!rs.length)return '<span class="faint">nincs válasz</span>';
  var h='';
  for(var i=0;i<rs.length;i++){
    var x=rs[i];
    h+='<details><summary>'+(slot==='A'?'A':'B')+' · '+(x.runIndex+1)+'. futás — '
     +num(x.durationMs/1000,2)+' mp · '+num(x.completionTokens)+' token · '+num(x.tokensPerSecond,1)+' t/mp'
     +(x.success?'':' <span class="bad">— hiba</span>')+'</summary>';
    if(x.error)h+='<pre class="bad">'+esc(x.error)+'</pre>';
    h+='<pre>'+esc(x.content||'(üres válasz)')+'</pre>';
    if(x.reasoningContent){
      h+='<details style="margin:0 8px 8px"><summary>Gondolatmenet ('+num(Math.round(x.reasoningContent.length/4))+' token körül)</summary>'
       +'<pre class="faint">'+esc(x.reasoningContent)+'</pre></details>';
    }
    h+='</details>';
  }
  return h;
}

function detailHtml(r){
  var h='<div class="row" style="margin-bottom:16px"><button class="btn" data-act="back">← Vissza a listához</button>'
   +'<span class="mono dim" style="font-size:13.5px">'+when(r.finishedAt)+'</span>'
   +'<span class="spacer">'+flags(r)+'</span></div>';

  /* The decision before the caveats: the reader of this page is the one who
     has to choose, not the one who measured. The notices follow right after. */
  h+=decisionHtml(r);

  if(r.skipped.length){
    h+='<div class="notice warn"><b>Részleges futás: '+(r.suiteSize-r.skipped.length)+' feladat futott, '
     +r.skipped.length+' kihagyva.</b> Kimaradt: '+esc(r.skipped.join(', '))
     +'. A pontszám csak a lefutott feladatokra vonatkozik — a nevező is más, mint egy teljes futásnál.</div>';
  }
  if(!r.controlled){
    var d='';for(var i=0;i<r.paramDifferences.length;i++){var p=r.paramDifferences[i];
      d+='<span class="mono" style="margin-right:14px">'+esc(p.label)+': <span class="ca">'+esc(p.a)+'</span> vs <span class="cb">'+esc(p.b)+'</span></span>';}
    h+='<div class="notice warn"><b>A két modell nem azonos feltételek mellett futott.</b><br>'+d
     +'<br>Ez érvényes mérés — két különböző modellnél sokszor nincs is más választás —, de a különbségek '
     +'egy része ezekből is fakadhat, nem csak a modellekből.</div>';
  }
  /* Different thinking modes, or a model that reasoned its token budget away:
     the numbers below compare configurations as much as models. */
  if(r.thinking&&r.thinking.warning){
    h+='<div class="notice warn thinking"><b>Gondolkodó mód.</b> '+esc(r.thinking.warning)+'</div>';
  }
  if(r.deterministic&&r.config.repeats>1){
    h+='<div class="notice info"><b>Determinisztikus dekódolás</b> (temp 0, top_p 1). Ilyenkor a '
     +r.config.repeats+' ismétlés nem a mintavételi szórást méri, hanem a szerveroldali '
     +'nemdeterminizmust: a batch-elést, a KV-gyorsítótárat és a kernelek sorrendjét.'
     +(r.config.metamorphic?' A metamorf jelű teszteknél viszont a 2. ismétléstől más prompt ment ki — ott a szórás a modellé.':'')
     +'</div>';
  }
  /* Did each model repeat itself? Byte for byte, and in score. */
  if(r.repro&&(r.repro.A||r.repro.B)){
    var rp='<div class="notice info repro"><b>Ismételhetőség</b> — ugyanaz a prompt, ugyanaz a gép és beállítás, '
     +Math.max(r.repro.A?r.repro.A.repeats:0,r.repro.B?r.repro.B.repeats:0)+' kör.';
    if(r.repro.A)rp+='<br><span class="ca">'+esc(r.A.model)+':</span> '+esc(r.repro.A.text);
    if(r.repro.B&&!one(r))rp+='<br><span class="cb">'+esc(r.B.model)+':</span> '+esc(r.repro.B.text);
    h+=rp+'<br><span class="dim">Bájtra azonos: a válasz és a gondolatmenet minden körben karakterre ugyanaz. '
     +'Azonos pontszám: a szöveg eltérhet, a döntés nem.</span></div>';
  }
  if(r.metamorphic&&r.config.repeats>1){
    h+='<div class="notice info metamorphic"><b>Metamorf ismétlés.</b> A 2. ismétléstől a metamorf jelű tesztek '
     +'átírt promptot kaptak — más sorrend, más mélység, más tárgynevek —, amelyen a helyes válasz nem változhat. '
     +'Ha a pontszám mégis mozdul, a modell a felszínre válaszolt, nem a feladatra.'
     +'<br><span class="ca">A:</span> '+esc(r.metamorphic.text.A)
     +(r.metamorphic.text.B?'<br><span class="cb">B:</span> '+esc(r.metamorphic.text.B):'')
     +'</div>';
  }

  h+='<div class="card"><div class="row" style="margin-bottom:14px">'
   +'<span class="dot a"></span><span class="mono" style="font-size:19px">'+esc(r.A.model)+'</span>'
   +(one(r)?'<span class="faint">egymodelles mérés</span>':'<span class="faint">vs</span>'
   +'<span class="dot b"></span><span class="mono" style="font-size:19px">'+esc(r.B.model)+'</span>')+'</div>';
  var o=one(r);

  h+='<div class="tiles">';
  /* The quality lead is highlighted only when the app would claim it: the
     tasks that split the models must lean one way beyond chance. Runs
     exported before this field existed fall back to the raw comparison. */
  var q=r.quality;
  var qHint=r.A.score.scoredTests+' zárt formájú feladat, futásonkénti medián';
  if(q&&q.winner==='tie'&&q.note)qHint+=' · '+esc(q.note);
  h+=tile('Minőség',qHint,
    num(r.A.score.pct)+'% <span class="faint" style="font-size:14.5px">'+r.A.score.earned+'/'+r.A.score.possible+'</span>',
    o?null:num(r.B.score.pct)+'% <span class="faint" style="font-size:14.5px">'+r.B.score.earned+'/'+r.B.score.possible+'</span>',
    q?q.winner==='A':r.A.score.earned>r.B.score.earned,q?q.winner==='B':r.B.score.earned>r.A.score.earned);
  h+=tile('Medián válaszidő','Feladatonkénti medián, csak a sikeres kérések',
    num(r.A.medianDurationSec,2)+' mp',o?null:num(r.B.medianDurationSec,2)+' mp',
    r.A.medianDurationSec<r.B.medianDurationSec,r.B.medianDurationSec<r.A.medianDurationSec);
  /* Beside the median: how long until an answer you can use, failed
     requests included. Highlighted only when the app would claim it. */
  var uw=r.usable?r.usable.winner:'tie';
  var uHint='Minden kérés ideje, a bukottaké is, osztva a sikeres válaszokkal';
  if(r.usable&&r.usable.caption)uHint+=' · '+esc(r.usable.caption);
  var sr=function(s){return '<span class="note">'+s.successes+'/'+s.runs+' sikeres</span>';};
  h+=tile('Idő / használható válasz',uHint,
    secs(usableOf(r.A))+sr(r.A),o?null:secs(usableOf(r.B))+sr(r.B),
    uw==='A',uw==='B');
  /* Since 2026-12 the total counts failed requests too; views carrying the
     thinking field were built that way, older ones counted answers only. */
  h+=tile('Generált token',r.thinking?'Minden kérésé, a bukottaké is, gondolkodással együtt'
     :'A sikeres kérésekből, gondolkodással együtt',
    num(r.A.totalCompletionTokens),o?null:num(r.B.totalCompletionTokens),
    r.A.totalCompletionTokens<r.B.totalCompletionTokens,r.B.totalCompletionTokens<r.A.totalCompletionTokens);
  h+=tile('Sebesség','Token/mp, az LM Studio saját mérése',
    num(r.A.tokensPerSecond,1)+' t/mp',o?null:num(r.B.tokensPerSecond,1)+' t/mp',
    r.A.tokensPerSecond>r.B.tokensPerSecond,r.B.tokensPerSecond>r.A.tokensPerSecond);
  h+='</div></div>';

  h+=categoryHtml(r);
  h+=gatesHtml(r);

  h+=perfHtml(r);

  /* provenance */
  h+='<div class="card"><h2>A futás körülményei</h2><div class="scroll"><table><tbody>';
  var rt=r.A.runtime||r.B.runtime||{};
  var rows=[
    ['Ismétlés',r.config.repeats+'× tesztenként'],
    ['Feladatok',(r.suiteSize-r.skipped.length)+'/'+r.suiteSize],
    ['A paraméterek','temp '+r.config.A.temperature+' · top_p '+r.config.A.topP+' · seed '+(r.config.A.seed===null?'véletlen':r.config.A.seed)+' · max '+r.config.A.maxTokens+' · ctx '+r.config.A.loadConfig.contextLength],
    o?null:['B paraméterek','temp '+r.config.B.temperature+' · top_p '+r.config.B.topP+' · seed '+(r.config.B.seed===null?'véletlen':r.config.B.seed)+' · max '+r.config.B.maxTokens+' · ctx '+r.config.B.loadConfig.contextLength],
    ['Futtatókörnyezet',[rt.name,rt.version,rt.quant,rt.format].filter(Boolean).join(' · ')||'—'],
    ['Gép',r.rig?[(r.rig.gpus&&r.rig.gpus[0]?r.rig.gpus[0].name:''),r.rig.cpu,r.rig.ramGb?r.rig.ramGb+' GB RAM':''].filter(Boolean).join(' · ')+(r.rig.approximate?' (böngészőbecslés)':''):'—'],
    ['Feladatkészlet',r.suiteFingerprint]
  ].filter(Boolean);
  for(var q=0;q<rows.length;q++){
    h+='<tr><td class="dim" style="width:180px;font-size:13.5px">'+rows[q][0]+'</td><td class="mono" style="font-size:13.5px">'+esc(rows[q][1])+'</td></tr>';
  }
  h+='</tbody></table></div></div>';

  /* per test */
  h+='<div class="card"><h2>Feladatonkénti eredmény</h2>';
  for(var t=0;t<r.tests.length;t++){
    var T=r.tests[t];
    var sa=T.A,sb=T.B;
    var cell=function(sv,cls){
      if(!sv||!sv.successes)return '<span class="bad mono">0/'+(sv?sv.maxScore:T.maxScore)+'</span> <span class="faint">egyetlen futás sem sikerült</span>';
      var full=sv.medianScore===sv.maxScore;
      return '<span class="mono '+(full?'good':(sv.medianScore>0?'warnc':'bad'))+'">'+sv.medianScore+'/'+sv.maxScore+'</span>'
       +(sv.consistent?'':' <span class="badge warn">ingadozó</span>')
       +' <span class="faint" style="font-size:12.5px">'+esc(sv.label||'')+'</span>';
    };
    h+='<div style="border-top:1px solid var(--line);padding:12px 0">';
    h+='<div class="row"><b style="font-size:14.5px">'+T.testId+'. '+esc(T.title)+'</b>'
     +catChip(T.category)
     +(T.longContext?' <span class="badge grey">hosszú kontextus</span>':'')
     +(T.executable?' <span class="badge grey">futtatható</span>':'')+'</div>';
    h+='<div class="faint" style="font-size:12.5px;margin:2px 0 8px">'+esc(T.description)+'</div>';
    /* The plain-language paragraph: what this task means for a reader who will
       never open the validator. It ships in runs.json, so old data files
       without it simply render without the box. */
    if(T.explainer){
      h+='<div style="border:1px solid var(--border);border-radius:10px;background:var(--card2);'
       +'padding:10px 12px;margin:0 0 10px;max-width:860px">'
       +'<div style="font-size:13.5px;line-height:1.6;color:var(--muted)">'+esc(T.explainer)+'</div>'
       +(T.industryRef?'<div class="mono faint" style="font-size:11.5px;margin-top:5px">Iparági minta: '+esc(T.industryRef)+'</div>':'')
       +'</div>';
    }
    h+='<div class="'+(o?'':'grid2')+'">';
    h+='<div><div class="row" style="gap:6px"><span class="dot a"></span>'+cell(sa)+'</div>'+critRows(sa)+'</div>';
    if(!o)h+='<div><div class="row" style="gap:6px"><span class="dot b"></span>'+cell(sb)+'</div>'+critRows(sb)+'</div>';
    h+='</div>';
    h+='<details style="margin-top:10px"><summary>A feladat promptja ('+num(Math.round(T.prompt.length/4))+' token körül)</summary><pre>'+esc(T.prompt)+'</pre></details>';
    h+='<div class="'+(o?'':'grid2')+'" style="margin-top:10px"><div>'+respBlock(r,T.testId,'A')+'</div>'+(o?'':'<div>'+respBlock(r,T.testId,'B')+'</div>')+'</div>';
    h+='</div>';
  }
  h+='</div>';

  if(r.prepLog&&r.prepLog.length){
    h+='<div class="card"><h2>VRAM és modellkezelés</h2><div class="scroll"><table><tbody>';
    for(var v=0;v<r.prepLog.length;v++){
      var e=r.prepLog[v];
      h+='<tr><td class="mono dim" style="width:60px;font-size:13.5px">'+esc(e.slot)+'</td>'
       +'<td class="mono" style="font-size:13.5px">'+esc(e.model)+'</td>'
       +'<td style="font-size:13.5px">'+(e.unloaded&&e.unloaded.length?'kidobva: '+esc(e.unloaded.join(', ')):'')
       +(e.loadTimeSeconds?' · betöltés '+num(e.loadTimeSeconds,1)+' mp':'')
       +(e.note?'<br><span class="'+(e.failed?'bad':'faint')+'">'+esc(e.note)+'</span>':'')+'</td></tr>';
    }
    h+='</tbody></table></div></div>';
  }

  return h;
}

/* ---------------------------------------------------------------- render - */

function render(){
  var app=document.getElementById('app');
  if(S.open){
    app.innerHTML=detailHtml(runById(S.open));
    /* Guarded: some embedded browsers and test environments have no scrollTo,
       and losing the whole render over a nicety would be a poor trade. */
    try{window.scrollTo(0,0);}catch(e){}
  }
  else{app.innerHTML=listHtml()+cmpHtml()+trendHtml();}
}

document.addEventListener('click',function(ev){
  var el=ev.target.closest('[data-act]');
  if(!el)return;
  var act=el.getAttribute('data-act');
  if(act==='open'){S.open=el.getAttribute('data-id');render();}
  else if(act==='back'){S.open=null;render();}
  else if(act==='filter'){S.filter=el.getAttribute('data-v');render();}
  else if(act==='clearsel'){S.sel=[];render();}
  else if(act==='sel'){
    var id=el.getAttribute('data-id'),i=S.sel.indexOf(id);
    if(i>=0)S.sel.splice(i,1);
    else{if(S.sel.length>=2)S.sel.shift();S.sel.push(id);}
    render();
  }
});
document.addEventListener('input',function(ev){
  if(ev.target.getAttribute&&ev.target.getAttribute('data-act')==='q'){
    S.q=ev.target.value;
    var pos=ev.target.selectionStart;
    render();
    var f=document.querySelector('[data-act=q]');
    if(f){f.focus();f.setSelectionRange(pos,pos);}
  }
});
document.addEventListener('change',function(ev){
  if(ev.target.getAttribute&&ev.target.getAttribute('data-act')==='model'){S.model=ev.target.value;render();}
});

function fail(msg){
  document.getElementById('app').innerHTML='<div class="notice warn">'+msg+'</div>';
}

fetch('./runs.json',{cache:'no-store'}).then(function(res){
  if(!res.ok)throw new Error('HTTP '+res.status);
  return res.json();
}).then(function(d){
  if(!d||d.format!=='lmstudio-benchmark-dashboard')throw new Error('A runs.json nem ehhez a felülethez tartozik.');
  S.data=d;
  document.getElementById('title').textContent=d.title;
  document.getElementById('sub').textContent=(d.subtitle?d.subtitle+' · ':'')+d.runs.length
    +' futás · generálva '+when(d.generatedAt);
  render();
}).catch(function(err){
  if(location.protocol==='file:'){
    fail('<b>Ez az oldal nem nyitható meg közvetlenül a fájlrendszerről.</b><br>'
      +'A böngésző biztonsági okból nem engedi, hogy egy <code>file://</code> oldal beolvassa a '
      +'<code>runs.json</code>-t. Indíts egy pici helyi szervert ebben a mappában, és onnan nyisd meg:'
      +'<pre style="margin-top:10px">python -m http.server 8000\\nnpx serve .</pre>'
      +'Feltöltve (GitHub Pages, Netlify, saját tárhely) minden további nélkül működik.');
  }else{
    fail('<b>A runs.json nem tölthető be.</b><br>'+esc(err.message)
      +'<br>Ellenőrizd, hogy a runs.json ugyanabban a mappában van-e, mint ez az index.html.');
  }
});
`;

/* ------------------------------------------------------------------ html --- */

export function buildDashboardHtml(options: { title?: string } = {}): string {
  const title = options.title ?? 'LM Studio · helyi benchmark';
  return `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="robots" content="index,follow">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
  <header style="margin-bottom:22px">
    <h1 id="title">${escapeHtml(title)}</h1>
    <p class="sub" id="sub">Betöltés…</p>
  </header>

  <main id="app"></main>

  <footer>
    Minden feladatnak egy leírható szabály szerint van helyes válasza; a pontszám a futásonkénti
    medián, és minden ismétlés külön van pontozva. A token-számok a szerver <code>usage</code>
    blokkjából jönnek, a sebesség az LM Studio saját mérése.
    <br>
    Ez az oldal statikus: nincs benne mérés, nincs hálózati hívás a <code>runs.json</code>-on kívül,
    és nincs külső függősége. Amit látsz, az a mellette lévő adatfájl tartalma.
  </footer>
</div>
<script>${SCRIPT}</script>
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
