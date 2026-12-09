/* soundOFF in-page editor.
   Open any page with ?edit (soundoff.fm/services?edit) to edit it in place.
   site.js loads this file instead of running its own effects, so the page
   stays as the HTML file describes it and can be written back to the repo.
   Saving commits the page's HTML file to GitHub with a token kept in this
   browser only. */
(function(){
'use strict';
var d=document,B=d.body,W=window;
var REPO='5gsmggjstg-ctrl/soundoff-fm',BRANCH='main',API='https://api.github.com/repos/'+REPO+'/contents/';
var TK='sof-edit-token',DR='sof-edit-draft:';
var path=(function(){var p=decodeURIComponent(location.pathname).replace(/^\/+/,'');if(!p||/\/$/.test(p))p+='index';return p.replace(/\.html$/,'')+'.html'})();
var PAGES=[['/','Home'],['/services','Services'],['/info','Info']];

/* What can be edited. Text blocks are typed into directly; a "block" is the
   unit the move, duplicate and delete buttons act on. */
var TEXT='h1,h2,h3,h4,p:not(.st),li,summary .lb>span,.qr button>span,blockquote';
var NOEDIT='header,nav,.navigation,.hd,svg,#tip,form .st';
var NAMES={H1:'Heading',H2:'Heading',H3:'Heading',H4:'Heading',P:'Text',LI:'List item',BLOCKQUOTE:'Quote',SPAN:'Label',DETAILS:'Dropdown'};
var BOOL=/ (open|required|defer|async|hidden|disabled|crossorigin|novalidate|readonly|checked|selected|multiple|autofocus|playsinline|muted|loop|controls|inert|reversed)=""/g;
var SVGVOID=/<(path|use|circle|rect|line|polyline|polygon|ellipse|stop|image)(\s[^<>]*)?><\/\1>/g;

function editable(t){
  if(!t||!t.closest||host.contains(t))return null;
  var e=t.closest(TEXT);
  if(!e||e.closest(NOEDIT))return null;
  return e;
}
function blockOf(e){
  var dt=e.closest('details');if(dt)return dt;
  var p=e.parentElement;
  if(p&&(p.matches('.wrap,main,section,article,ul,ol')||p===B))return e;
  return null;
}
function label(e){
  if(e.matches('details>p'))return 'Dropdown text';
  if(e.matches('summary .lb>span'))return 'Dropdown title';
  if(e.matches('.qr button>span'))return 'Button';
  if(e.matches('.quote'))return 'Quote';
  if(e.matches('.cr'))return 'Footer';
  return NAMES[e.tagName]||'Text';
}

/* ---------- serialising back to the HTML file ---------- */
[].forEach.call(d.querySelectorAll('details'),function(x){x.setAttribute('data-ed-open',x.open?'1':'0')});
function clean(root){
  [].forEach.call(root.querySelectorAll('[contenteditable],[spellcheck]'),function(x){x.removeAttribute('contenteditable');x.removeAttribute('spellcheck')});
  [].forEach.call(root.querySelectorAll('details[data-ed-open]'),function(x){x.open=x.getAttribute('data-ed-open')==='1';x.removeAttribute('data-ed-open')});
  [].forEach.call(root.querySelectorAll('[style=""]'),function(x){x.removeAttribute('style')});
  var tw=d.createTreeWalker(root,NodeFilter.SHOW_TEXT),n;
  while((n=tw.nextNode()))if(n.nodeValue.indexOf('\u00a0')>=0&&!(n.parentElement&&n.parentElement.closest('pre,code')))n.nodeValue=n.nodeValue.replace(/(\S)\u00a0(?=\S)/g,'$1 ').replace(/\u00a0(?= )|(?: )\u00a0/g,' ');
  [].forEach.call(root.querySelectorAll('.lb[data-t]'),function(x){var s=x.firstElementChild;if(s)x.setAttribute('data-t',s.textContent)});
  return root;
}
function bodyHTML(){
  return clean(B.cloneNode(true)).innerHTML.replace(BOOL,' $1').replace(SVGVOID,function(m,t,a){return '<'+t+(a||'')+'/>'});
}
function snap(){ /* state for undo: keeps data-ed-open, drops editing attributes */
  var c=B.cloneNode(true);
  [].forEach.call(c.querySelectorAll('[contenteditable],[spellcheck]'),function(x){x.removeAttribute('contenteditable');x.removeAttribute('spellcheck')});
  [].forEach.call(c.querySelectorAll('details[data-ed-open]'),function(x){x.open=x.getAttribute('data-ed-open')==='1'});
  return c.innerHTML;
}
function splice(src,html){
  var o=/<body\b[^>]*>/i.exec(src),c=src.lastIndexOf('</body>');
  if(!o||c<0)throw new Error('This file has no <body>.');
  var tail=/\s*$/.exec(src.slice(0,c))[0]; /* the parser moves text after </body> into the body; keep the file's own spacing */
  return src.slice(0,o.index+o[0].length)+html.replace(/\s+$/,'')+tail+src.slice(c);
}

/* ---------- UI shell (shadow DOM, outside <body> so it is never saved) ---------- */
var host=d.createElement('sof-editor');
d.documentElement.appendChild(host);
var R=host.attachShadow({mode:'open'});
var I={
  undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  bold:'<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  ital:'<path d="M10 5h8M6 19h8M14 5l-4 14"/>',
  accent:'<circle cx="12" cy="12" r="6" fill="orangered" stroke="none"/>',
  link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  clear:'<path d="M5 5h11M10 5 7 19M4 20 20 4"/>',
  up:'<path d="M12 19V5M6 11l6-6 6 6"/>',
  down:'<path d="M12 5v14M6 13l6 6 6-6"/>',
  dup:'<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V4H4v12h4"/>',
  add:'<path d="M12 5v14M5 12h14"/>',
  del:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  done:'<path d="m5 12 5 5 9-10"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  more:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'
};
function ic(n){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+I[n]+'</svg>'}
function btn(n,act,tip){return '<button type="button" data-a="'+act+'" title="'+tip+'" aria-label="'+tip+'">'+ic(n)+'</button>'}
R.innerHTML='<style>'+
':host{all:initial}*{box-sizing:border-box}'+
'.ui{font:13px/1.2 "Courier Prime",ui-monospace,Menlo,monospace;color:#fff;-webkit-tap-highlight-color:transparent}'+
'button{font:inherit;color:inherit;background:none;border:0;margin:0;padding:0 10px;height:36px;min-width:36px;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;border-radius:4px;white-space:nowrap}'+
'button:hover{background:#ffffff1f}button:active{background:#ffffff33}button[disabled]{opacity:.35;pointer-events:none}'+
'button svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'+
'.bar{position:fixed;left:0;right:0;top:0;z-index:2147483646;display:flex;align-items:center;gap:2px;padding:6px 8px;padding-top:max(6px,env(safe-area-inset-top));background:#000;border-bottom:1px solid #333;height:auto}'+
'.bar .brand{color:orangered;font-weight:700;padding:0 6px;letter-spacing:.02em}'+
'.bar select{font:inherit;color:#fff;background:#111;border:1px solid #333;border-radius:4px;height:32px;padding:0 6px;max-width:42vw}'+
'.bar .sp{flex:1}.bar .st{color:#aaa;padding:0 6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}'+
'.bar .save{background:orangered;color:#000;font-weight:700;padding:0 14px}.bar .save:hover{background:#ff6a33}'+
'.box{position:fixed;z-index:2147483644;pointer-events:none;border:1px dashed #ff450099;border-radius:2px;display:none}'+
'.box.sel{border:2px solid orangered;z-index:2147483645}'+
'.tag{position:absolute;left:-2px;top:-20px;background:orangered;color:#000;font:700 11px/18px "Courier Prime",ui-monospace,monospace;padding:0 6px;border-radius:2px 2px 0 0;white-space:nowrap}'+
'.tb{position:fixed;z-index:2147483646;display:none;align-items:center;gap:1px;padding:4px;background:#111;border:1px solid #333;border-radius:8px;box-shadow:0 8px 24px #000a;max-width:calc(100vw - 16px);overflow-x:auto;scrollbar-width:none}'+
'.tb::-webkit-scrollbar{display:none}.tb .sep{width:1px;align-self:stretch;margin:4px 3px;background:#333;flex:none}.tb button{flex:none}'+
'.tb .on{color:orangered}.grp{display:contents}'+
'.tb.dock{border-radius:0;border-width:1px 0 0;max-width:none;padding:4px 4px max(4px,env(safe-area-inset-bottom));box-shadow:0 -6px 20px #000a;-webkit-mask:linear-gradient(90deg,#000 calc(100% - 28px),#0006)}'+
'.tb.dock.end{-webkit-mask:none}.tb.dock button{min-width:40px;padding:0 8px}'+
'.ln{display:none;align-items:center;gap:4px;padding:2px}.ln input{font:inherit;color:#fff;background:#000;border:1px solid #444;border-radius:4px;height:32px;padding:0 8px;width:min(260px,60vw)}'+
'.tb.linking>:not(.ln){display:none!important}.tb.linking .ln{display:flex}'+
'.sh{position:fixed;inset:0;z-index:2147483647;display:none;align-items:center;justify-content:center;background:#000c;padding:16px}'+
'.sh.on{display:flex}.card{background:#111;border:1px solid #333;border-radius:10px;padding:18px;max-width:420px;width:100%;line-height:1.45}'+
'.card h2{font-size:16px;margin:0 0 8px;color:orangered}.card p{margin:0 0 10px;color:#ccc}.card a{color:orangered}'+
'.card input{font:inherit;width:100%;color:#fff;background:#000;border:1px solid #444;border-radius:4px;height:40px;padding:0 10px;margin:4px 0 12px}'+
'.card .row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}.card .row button{border:1px solid #444}.card .row .pri{background:orangered;color:#000;border-color:orangered;font-weight:700}'+
'.toast{position:fixed;left:50%;bottom:max(16px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483647;background:#111;border:1px solid #333;border-radius:8px;padding:10px 14px;max-width:calc(100vw - 32px);display:none;align-items:center;gap:10px;box-shadow:0 8px 24px #000a}'+
'.toast.on{display:flex}.toast.err{border-color:orangered}.toast button{border:1px solid #444;height:30px}'+
'@media (pointer:coarse){button{height:44px;min-width:44px}.bar select{height:38px}}'+
'.save.dirty::after{content:"";width:7px;height:7px;border-radius:50%;background:#000;margin-left:2px}'+
'@media (max-width:560px){.bar .brand,.bar .lbl,.bar .st{display:none}}'+
'</style>'+
'<div class="ui">'+
'<div class="bar" role="toolbar" aria-label="Editor">'+
'<span class="brand">EDIT</span><select aria-label="Page"></select>'+
btn('undo','undo','Undo')+btn('redo','redo','Redo')+
'<span class="st" role="status"></span><span class="sp"></span>'+
btn('more','menu','Editor settings')+
'<button type="button" class="save" data-a="save">Save</button>'+
'<button type="button" data-a="exit" title="Leave edit mode" aria-label="Leave edit mode">'+ic('x')+'<span class="lbl">Exit</span></button>'+
'</div>'+
'<div class="box hov"></div><div class="box sel"><span class="tag"></span></div>'+
'<div class="tb" role="toolbar" aria-label="Format">'+
'<span class="grp t">'+btn('bold','bold','Bold')+btn('ital','italic','Italic')+btn('accent','accent','Orange accent')+btn('link','link','Link')+btn('clear','clear','Clear formatting')+'</span>'+
'<span class="sep t"></span>'+
'<span class="grp b">'+btn('up','up','Move up')+btn('down','down','Move down')+btn('dup','dup','Duplicate')+btn('add','add','Add text below')+btn('eye','open','Open by default')+btn('del','del','Delete')+'</span>'+
'<span class="sep b"></span>'+btn('done','deselect','Done')+
'<span class="ln"><input type="url" placeholder="https:// or mailto:" aria-label="Link address">'+
'<button type="button" data-a="linkok">Apply</button><button type="button" data-a="unlink">Remove</button><button type="button" data-a="linkx" aria-label="Cancel">'+ic('x')+'</button></span>'+
'</div>'+
'<div class="sh tok" role="dialog" aria-modal="true" aria-label="Connect GitHub"><div class="card">'+
'<h2>Connect to GitHub to save</h2>'+
'<p>Saving writes this page straight to the site\'s repository, and it goes live about a minute later.</p>'+
'<p>Make a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a>: pick only the <b>soundoff-fm</b> repository and give it <b>Contents: Read and write</b>. Paste it here. It stays in this browser only.</p>'+
'<input type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…" aria-label="GitHub token">'+
'<div class="row"><button type="button" data-a="forget">Forget token</button><button type="button" data-a="tokx">Cancel</button><button type="button" class="pri" data-a="tokok">Save token</button></div>'+
'</div></div>'+
'<div class="toast" role="status"><span class="m"></span><span class="acts"></span></div>'+
'</div>';
function $(s){return R.querySelector(s)}
var bar=$('.bar'),tb=$('.tb'),hov=$('.hov'),sel=$('.sel'),tag=$('.tag'),st=$('.bar .st'),tok=$('.tok'),toastEl=$('.toast'),lnIn=$('.ln input');

/* page switcher */
var ps=$('.bar select'),here='/'+path.replace(/(^|\/)index\.html$/,'$1').replace(/\.html$/,'');
var pre=/^test\//.test(path)?'/test':'';
PAGES.forEach(function(p){var o=d.createElement('option'),v=(pre+p[0]).replace(/\/\/$/,'/');if(pre&&p[0]==='/')v=pre+'/';o.value=v;o.textContent=(pre?'test · ':'')+p[1];if(v===here||v===here+'/')o.selected=true;ps.appendChild(o)});
ps.addEventListener('change',function(){go(ps.value+'?edit')});
function go(u){commit();location.href=u}

/* keep page content clear of the fixed bar */
var padS=d.createElement('style');d.head.appendChild(padS);
var dock=matchMedia('(max-width:700px),(pointer:coarse)');
function pad(){var h=bar.offsetHeight;padS.textContent='html{scroll-padding-top:'+(h+60)+'px;scroll-padding-bottom:'+(dock.matches?80:20)+'px}body{margin-top:'+h+'px!important}.wm{opacity:.18!important;pointer-events:none!important}'}

/* ---------- toast ---------- */
var tt;
function toast(msg,acts,err,stay){
  clearTimeout(tt);toastEl.querySelector('.m').textContent=msg;
  var a=toastEl.querySelector('.acts');a.innerHTML='';
  (acts||[]).forEach(function(x){var b=d.createElement('button');b.type='button';b.textContent=x[0];b.onclick=function(){hideToast();x[1]()};a.appendChild(b)});
  toastEl.className='toast on'+(err?' err':'');
  if(!stay)tt=setTimeout(hideToast,acts&&acts.length||err?7000:3000);
}
function hideToast(){toastEl.className='toast'}

/* ---------- history ---------- */
var base=snap(),hist=[base],hi=0;
function dirty(){return hist[hi]!==base}
function status(m){st.textContent=m!=null?m:dirty()?'unsaved changes':'';$('.save').classList.toggle('dirty',dirty());$('[data-a=undo]').disabled=hi<1;$('[data-a=redo]').disabled=hi>=hist.length-1}
function commit(){
  var s=snap();
  if(s!==hist[hi]){hist.splice(hi+1);hist.push(s);hi++;if(hist.length>80){hist.shift();hi--}
    try{localStorage.setItem(DR+path,JSON.stringify({base:base,html:s,t:Date.now()}))}catch(e){}}
  status();
}
function restore(s){deselect();B.innerHTML=s;pad();status()}
function undo(){commit();if(hi>0){hi--;restore(hist[hi])}}
function redo(){if(hi<hist.length-1){hi++;restore(hist[hi])}}
var it;function later(){clearTimeout(it);it=setTimeout(commit,700)}

/* ---------- selection ---------- */
var cur=null,curB=null,hovE=null;
function select(e){
  if(cur===e)return;
  deselect(true);
  cur=e;curB=blockOf(e);
  e.setAttribute('contenteditable','true');e.setAttribute('spellcheck','true');
  [].forEach.call(e.querySelectorAll('button,svg,.n'),function(x){x.setAttribute('contenteditable','false')});
  tag.textContent=label(e);
  var isB=!!curB;
  [].forEach.call(R.querySelectorAll('.tb .b'),function(x){x.style.display=isB?'':'none'});
  var single=e.matches('summary .lb>span,.qr button>span');
  [].forEach.call(R.querySelectorAll('.tb .t'),function(x){x.style.display=single?'none':''});
  $('[data-a=add]').style.display=curB&&curB.parentElement&&curB.parentElement.matches('.wrap,main,section,article')?'':'none';
  var dt=curB&&curB.tagName==='DETAILS';
  $('[data-a=open]').style.display=dt?'':'none';
  $('[data-a=open]').classList.toggle('on',dt&&curB.getAttribute('data-ed-open')==='1');
  if(dt&&!curB.open)curB.open=true;
  tb.classList.remove('linking');
  tb.style.display='flex';sel.style.display='block';
  e.focus({preventScroll:true});
  place();
}
function deselect(keep){
  if(!cur)return;
  var e=cur;cur=curB=null;
  e.removeAttribute('contenteditable');e.removeAttribute('spellcheck');
  [].forEach.call(e.querySelectorAll('[contenteditable]'),function(x){x.removeAttribute('contenteditable')});
  if(!e.innerHTML.replace(/<br>/g,'').trim()&&!e.matches('summary .lb>span,.qr button>span'))e.innerHTML='';
  tb.style.display='none';sel.style.display='none';tb.classList.remove('linking');
  var s=W.getSelection();if(s&&!keep)s.removeAllRanges();
  commit();
}
function rectBox(el,box){
  var r=el.getBoundingClientRect();
  box.style.left=(r.left-4)+'px';box.style.top=(r.top-4)+'px';box.style.width=(r.width+8)+'px';box.style.height=(r.height+8)+'px';
  return r;
}
function place(){
  if(hovE&&hovE!==cur){hov.style.display='block';rectBox(hovE,hov)}else hov.style.display='none';
  if(!cur)return;
  if(!cur.isConnected){deselect();return}
  var r=rectBox(cur,sel),vv=W.visualViewport,vt=vv?vv.offsetTop:0,vh=vv?vv.height:innerHeight,vl=vv?vv.offsetLeft:0,vw=vv?vv.width:innerWidth;
  tb.classList.toggle('dock',dock.matches);
  if(dock.matches){tb.style.left=vl+'px';tb.style.width=vw+'px';tb.style.top=(vt+vh-tb.offsetHeight)+'px';tb.classList.toggle('end',tb.scrollLeft+tb.clientWidth>=tb.scrollWidth-2);return}
  tb.style.width='';
  var th=tb.offsetHeight,tw=tb.offsetWidth,top0=vt+bar.offsetHeight+8;
  var y=r.top-th-28;
  if(y<top0)y=r.bottom+10;
  if(y+th>vt+vh-8)y=Math.max(top0,Math.min(r.top-th-28,vt+vh-th-8));
  if(r.bottom<top0||r.top>vt+vh)y=vt+vh-th-12; /* element scrolled away: dock at the bottom */
  var x=Math.min(Math.max(vl+8,r.left),vl+vw-tw-8);
  tb.style.left=x+'px';tb.style.top=y+'px';
}
var rq=0;function rp(){if(!rq){rq=1;requestAnimationFrame(function(){rq=0;place()})}}
addEventListener('scroll',rp,{passive:true});addEventListener('resize',function(){pad();rp()});
if(W.visualViewport){visualViewport.addEventListener('resize',rp);visualViewport.addEventListener('scroll',rp)}

/* ---------- page interaction ---------- */
d.addEventListener('pointerover',function(e){if(e.pointerType!=='mouse')return;var t=editable(e.target);if(t!==hovE){hovE=t;rp()}},true);
d.addEventListener('click',function(e){
  if(e.target===host)return;
  var t=editable(e.target);
  var a=e.target.closest&&e.target.closest('a[href]');
  if(t){
    if(a||e.target.closest('summary,button'))e.preventDefault();
    if(cur!==t)select(t);
    return;
  }
  if(a){ /* keep edit mode while moving between pages */
    e.preventDefault();var h=a.getAttribute('href');
    if(/^\//.test(h))go(h.replace(/[?#].*$/,'')+'?edit');
    return;
  }
  if(e.target.closest('summary'))return; /* let dropdowns open and close */
  if(e.target.closest('form'))e.preventDefault();
  deselect();
},true);
d.addEventListener('submit',function(e){e.preventDefault()},true);
d.addEventListener('keydown',function(e){
  var m=e.metaKey||e.ctrlKey;
  if(m&&!e.altKey&&(e.key==='s'||e.key==='S')){e.preventDefault();save();return}
  if(!cur){
    if(m&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()}
    return;
  }
  if(e.key==='Escape'){deselect();return}
  if(e.key==='Enter'){
    e.preventDefault();
    if(cur.matches('h1,h2,h3,h4,summary .lb>span,.qr button>span'))return;
    d.execCommand('insertLineBreak');return;
  }
  if(e.key===' '&&cur.closest('summary,button')){e.preventDefault();d.execCommand('insertText',false,' ');return}
  if(m&&e.key.toLowerCase()==='k'){e.preventDefault();openLink();return}
},true);
d.addEventListener('keyup',function(e){if(cur&&e.key===' '&&cur.closest('summary,button'))e.preventDefault()},true);
d.addEventListener('paste',function(e){if(!cur)return;e.preventDefault();var t=(e.clipboardData||W.clipboardData).getData('text/plain');d.execCommand('insertText',false,t)},true);
d.addEventListener('input',function(){if(cur){later();rp();status('editing…')}},true);
d.addEventListener('selectionchange',function(){if(!cur)return;$('[data-a=bold]').classList.toggle('on',d.queryCommandState('bold'));$('[data-a=italic]').classList.toggle('on',d.queryCommandState('italic'));var s=W.getSelection(),n=s&&s.anchorNode;n=n&&(n.nodeType===1?n:n.parentElement);$('[data-a=accent]').classList.toggle('on',!!(n&&n.closest('.accent')&&cur.contains(n)));$('[data-a=link]').classList.toggle('on',!!(n&&n.closest('a')&&cur.contains(n)))});
addEventListener('beforeunload',function(e){commit()});

/* ---------- toolbar actions ---------- */
var savedRange=null;
function keepRange(){var s=W.getSelection();savedRange=s&&s.rangeCount&&cur&&cur.contains(s.anchorNode)?s.getRangeAt(0).cloneRange():null}
function backRange(){if(!savedRange)return;var s=W.getSelection();s.removeAllRanges();s.addRange(savedRange)}
function selNode(){var s=W.getSelection(),n=s&&s.rangeCount?s.anchorNode:null;return n&&(n.nodeType===1?n:n.parentElement)}
function accent(){
  var s=W.getSelection();if(!s.rangeCount)return;
  var n=selNode(),a=n&&n.closest('.accent');
  if(a&&cur.contains(a)){while(a.firstChild)a.parentNode.insertBefore(a.firstChild,a);a.remove();return}
  var r=s.getRangeAt(0);if(r.collapsed){toast('Select some words first.');return}
  var sp=d.createElement('span');sp.className='accent';
  try{sp.appendChild(r.extractContents());r.insertNode(sp);s.removeAllRanges();var nr=d.createRange();nr.selectNodeContents(sp);s.addRange(nr)}catch(e){}
}
function openLink(){
  keepRange();var n=selNode(),a=n&&n.closest('a');
  if(!a&&(!savedRange||savedRange.collapsed)){toast('Select the words to link first.');return}
  lnIn.value=a?a.getAttribute('href'):'';tb.classList.add('linking');place();setTimeout(function(){lnIn.focus()},0);
}
function applyLink(){
  var u=lnIn.value.trim();tb.classList.remove('linking');
  if(!u){return}
  if(!/^(https?:|mailto:|tel:|\/|#)/i.test(u))u=(/@/.test(u)&&!/\//.test(u)?'mailto:':'https://')+u;
  cur.focus({preventScroll:true});backRange();
  var n=selNode(),a=n&&n.closest('a');
  if(!a||!cur.contains(a)){d.execCommand('createLink',false,u);n=selNode();a=n&&(n.closest('a')||(n.querySelector&&n.querySelector('a[href="'+u.replace(/"/g,'\\"')+'"]')))}
  if(a){a.setAttribute('href',u);if(/^https?:/i.test(u)){a.setAttribute('target','_blank');a.setAttribute('rel','noopener noreferrer')}else{a.removeAttribute('target');a.removeAttribute('rel')}}
  commit();
}
function unlink(){tb.classList.remove('linking');cur.focus({preventScroll:true});backRange();var n=selNode(),a=n&&n.closest('a');if(a&&cur.contains(a)){while(a.firstChild)a.parentNode.insertBefore(a.firstChild,a);a.remove()}else d.execCommand('unlink');commit()}
function move(dir){
  var b=curB,e=cur;if(!b)return;
  var sib=dir<0?b.previousElementSibling:b.nextElementSibling;
  while(sib&&sib.matches('script,style,template,input[type=hidden]'))sib=dir<0?sib.previousElementSibling:sib.nextElementSibling;
  if(!sib){toast(dir<0?'Already at the top of this section.':'Already at the bottom of this section.');return}
  dir<0?sib.before(b):sib.after(b);
  commit();e.scrollIntoView({block:'nearest',behavior:'smooth'});cur=null;select(e);
}
function dup(){
  var b=curB;if(!b)return;var c=b.cloneNode(true);clean0(c);b.after(c);commit();
  var t=editable(c.matches(TEXT)?c:c.querySelector(TEXT));if(t){deselect();select(t)}
}
function clean0(c){[c].concat([].slice.call(c.querySelectorAll('[contenteditable],[spellcheck]'))).forEach(function(x){x.removeAttribute('contenteditable');x.removeAttribute('spellcheck')})}
function add(){
  var b=curB;if(!b)return;var p=d.createElement('p');p.textContent='New text';b.after(p);commit();deselect();select(p);
  var s=W.getSelection(),r=d.createRange();r.selectNodeContents(p);s.removeAllRanges();s.addRange(r);
}
function del(){
  var b=curB;if(!b)return;var nx=b.nextElementSibling;
  deselect();b.remove();commit();
  toast('Deleted.',[['Undo',undo]]);
}
function toggleOpen(){if(!curB)return;var o=curB.getAttribute('data-ed-open')==='1';curB.setAttribute('data-ed-open',o?'0':'1');$('[data-a=open]').classList.toggle('on',!o);commit();toast(o?'Starts closed for visitors.':'Starts open for visitors.')}

tb.addEventListener('scroll',rp,{passive:true});
tb.addEventListener('pointerdown',function(e){if(!e.target.closest('input'))e.preventDefault()}); /* keep the text selection */
R.addEventListener('click',function(e){
  var b=e.target.closest('[data-a]');if(!b)return;
  var a=b.getAttribute('data-a');
  switch(a){
    case 'bold':d.execCommand('bold');commit();break;
    case 'italic':d.execCommand('italic');commit();break;
    case 'accent':accent();commit();break;
    case 'clear':d.execCommand('removeFormat');var n=selNode(),x=n&&n.closest('.accent');if(x&&cur.contains(x)){while(x.firstChild)x.parentNode.insertBefore(x.firstChild,x);x.remove()}commit();break;
    case 'link':openLink();break;
    case 'linkok':applyLink();break;
    case 'unlink':unlink();break;
    case 'linkx':tb.classList.remove('linking');place();break;
    case 'up':move(-1);break;
    case 'down':move(1);break;
    case 'dup':dup();break;
    case 'add':add();break;
    case 'del':del();break;
    case 'open':toggleOpen();break;
    case 'deselect':deselect();break;
    case 'undo':undo();break;
    case 'redo':redo();break;
    case 'save':save();break;
    case 'menu':showTok();break;
    case 'exit':commit();if(dirty())toast('You have unsaved changes. They stay in this browser as a draft.',[['Leave anyway',leave],['Stay',function(){}]],false,true);else leave();break;
    case 'tokok':setTok();break;
    case 'tokx':tok.classList.remove('on');break;
    case 'forget':try{localStorage.removeItem(TK)}catch(e){}tok.querySelector('input').value='';tok.classList.remove('on');toast('Token removed from this browser.');break;
  }
  place();
});
lnIn.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();applyLink();place()}if(e.key==='Escape'){tb.classList.remove('linking');place()}});
function leave(){location.href=location.pathname}

/* ---------- GitHub ---------- */
function getTok(){try{return localStorage.getItem(TK)}catch(e){return null}}
var after=null;
function showTok(then){after=typeof then==='function'?then:null;var i=tok.querySelector('input');i.value=getTok()||'';tok.classList.add('on');setTimeout(function(){i.focus()},50)}
function setTok(){
  var v=tok.querySelector('input').value.trim();if(!v)return;
  gh('GET',null,v).then(function(){
    try{localStorage.setItem(TK,v)}catch(e){}
    tok.classList.remove('on');toast('Connected. Saving is on.');
    var f=after;after=null;if(f)f();
  },function(er){toast(er.message,null,true)});
}
function b64e(s){var b=new TextEncoder().encode(s),o='';for(var i=0;i<b.length;i+=0x8000)o+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return btoa(o)}
function b64d(s){var b=atob(s.replace(/\s/g,'')),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new TextDecoder().decode(u)}
function gh(method,body,t){
  return fetch(API+path.split('/').map(encodeURIComponent).join('/')+(method==='GET'?'?ref='+BRANCH:''),{
    method:method,cache:'no-store',
    headers:{'Accept':'application/vnd.github+json','Authorization':'Bearer '+(t||getTok()),'X-GitHub-Api-Version':'2022-11-28'},
    body:body?JSON.stringify(body):undefined
  }).then(function(r){return r.json().catch(function(){return{}}).then(function(j){
    if(r.ok)return j;
    var m=r.status===401?'GitHub did not accept the token. Check it or make a new one.':
      r.status===403||r.status===404?'The token cannot '+(method==='GET'?'read':'write to')+' '+path+'. It needs Contents: Read and write on soundoff-fm.':
      r.status===409?'Someone else saved this page a moment ago. Reload, then make your edit again.':
      (j.message||('GitHub error '+r.status));
    var er=new Error(m);er.status=r.status;throw er;
  })},function(){throw new Error('No connection to GitHub. Your edits are kept in this browser.')});
}
var startSha=null;
if(getTok())gh('GET').then(function(j){startSha=j.sha},function(){});
var saving=false;
function save(force){
  if(saving)return;
  if(!getTok()){showTok(function(){save()});return}
  deselect();commit();
  saving=true;status('saving…');
  var sv=$('.save');sv.disabled=true;
  gh('GET').then(function(j){
    if(startSha&&j.sha!==startSha&&force!==true){
      var e=new Error('stale');e.stale=true;throw e;
    }
    var src=b64d(j.content),out=splice(src,bodyHTML());
    if(out===src){base=hist[hi];return 'same'}
    return gh('PUT',{message:'Edit '+path+' from the page editor',content:b64e(out),sha:j.sha,branch:BRANCH}).then(function(r){
      startSha=r.content&&r.content.sha;base=hist[hi];
      try{localStorage.removeItem(DR+path)}catch(e){}
      return r;
    });
  }).then(function(r){
    saving=false;sv.disabled=false;status();
    if(r==='same')toast('Nothing to save. The page already matches.');
    else toast('Saved. Live on soundoff.fm in about a minute.',[['View commit',function(){open(r.commit.html_url,'_blank','noopener')}],['OK',function(){}]]);
  },function(er){
    saving=false;sv.disabled=false;status();
    if(er.stale)toast('This page was changed on GitHub after you opened the editor. Saving now would replace that change.',[['Save anyway',function(){save(true)}],['Cancel',function(){}]],true,true);
    else toast(er.message,null,true);
  });
}

/* ---------- start ---------- */
pad();status();
try{
  var dr=JSON.parse(localStorage.getItem(DR+path)||'null');
  if(dr&&dr.html&&dr.html!==base){
    if(dr.base===base)toast('You have unsaved edits on this page from before.',[['Restore',function(){B.innerHTML=dr.html;hist.push(dr.html);hi=hist.length-1;pad();status()}],['Discard',function(){localStorage.removeItem(DR+path)}]],false,true);
    else toast('The page changed since your last unsaved edits, so they were set aside.',[['Restore anyway',function(){B.innerHTML=dr.html;hist.push(dr.html);hi=hist.length-1;pad();status()}],['Discard',function(){localStorage.removeItem(DR+path)}]],false,true);
  }
}catch(e){}
W.__sofEditor={bodyHTML:bodyHTML,splice:splice,path:path,select:select,commit:commit};
})();
