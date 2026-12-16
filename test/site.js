(function(){
var d=document;
if(/[?&]edit(=|&|$)/.test(location.search)){var ep=location.pathname.replace(/^\//,'').replace(/\.html$/,'');if(ep===''||/\/$/.test(ep))ep+='index';location.replace('/edit/#'+ep);return}
var t=d.getElementById('tip'),cl=function(v,a,b){return v<a?a:v>b?b:v};
if(t){
var cur,x=0,y=0,w=0,h=0,to,
find=function(n){return n&&n.closest?n.closest('[data-tip]'):null},
place=function(){t.style.transform='translate('+cl(x+16,8,innerWidth-w-8)+'px,'+(y+20>innerHeight-h-8?y-h-12:y+20)+'px)'},
show=function(el){cur=el;t.textContent=el.dataset.tip;t.className='on'+(el.closest('#book')?' k':'');w=t.offsetWidth;h=t.offsetHeight;place()},
off=function(){cur=0;t.className=''};
addEventListener('pointermove',function(e){x=e.clientX;y=e.clientY;var el=find(e.target);el?el!==cur?show(el):place():cur&&off()},{passive:true});
addEventListener('pointerdown',function(e){if(e.pointerType==='mouse')return;x=e.clientX;y=e.clientY;var el=find(e.target);clearTimeout(to);el?(show(el),to=setTimeout(off,1600)):off()},{passive:true});
d.addEventListener('focusin',function(e){var el=find(e.target);if(el){var r=el.getBoundingClientRect();x=r.left;y=r.top;show(el)}});
d.addEventListener('focusout',off);
}
d.addEventListener('click',function(e){
var a=e.target.closest&&e.target.closest('a[href^="http"]');
if(!a||e.button||e.metaKey||e.ctrlKey||e.shiftKey||!matchMedia('(pointer:fine)').matches)return;
e.preventDefault();
var W=screen.availWidth,H=screen.availHeight,w=Math.min(480,W),h=Math.min(760,H);
open(a.href,'_blank','popup,noopener,noreferrer,width='+w+',height='+h+',left='+(W-w>>1)+',top='+(H-h>>1));
});
if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
d.addEventListener('click',function(e){
var a=e.target.closest&&e.target.closest('a[href^="/"]');
if(!a||e.button||e.metaKey||e.ctrlKey||e.shiftKey||a.target)return;
e.preventDefault();d.documentElement.className='out';
setTimeout(function(){location.href=a.href},130);
});
addEventListener('pageshow',function(e){if(e.persisted)d.documentElement.className=''});
}
/* Phone and desktop start differently: a dropdown's data-ph-open (set in the editor) is how it starts on phone; without one, process steps
   start closed on phone and everything else as on desktop. data-sof-open notes the file's own state for the editor (never saved). */
if(matchMedia('(max-width:600px)').matches)[].forEach.call(d.querySelectorAll('#info details'),function(x){var v=x.getAttribute('data-ph-open'),o=v!=null?v==='1':x.classList.contains('pr')?false:x.open;if(o!==x.open){x.setAttribute('data-sof-open',x.open?'1':'0');x.open=o}});
var fl=/[?&]flow=([1-3])/.exec(location.search);if(fl)d.body.classList.add('f'+fl[1]); /* step-flow style previews: ?flow=1|2|3 */
var sy=function(g){var o=d.querySelector('#info details.'+g)&&!d.querySelector('#info details.'+g+':not([open])'); /* − only once every one is open */[].forEach.call(d.querySelectorAll('.ca[data-g="'+g+'"]'),function(b){b.classList.toggle('o',!!o)})};
var EZ='cubic-bezier(.45,0,.55,1)',IN=90,mo=!!Element.prototype.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches,sx=function(x){return x._s==null?x.open:x._s};
var rv=function(x,o){var p=x.querySelector('p');(x._a||[]).forEach(function(a){a.cancel()});x._s=o;if(!mo||!p){x.open=o;return}
if(o)x.open=true;var ps=getComputedStyle(p),H=p.offsetHeight,ph=p.querySelector('.ph');if(!ph){ph=d.createElement('i');ph.className='ph';p.appendChild(ph)}
var f=function(k){return o?k:k.slice().reverse()},opt={duration:IN,easing:EZ,fill:'both'};
x._a=[p.animate(f([{clipPath:'inset(0 0 100% 0)'},{clipPath:'inset(0 0 0% 0)'}]),opt),ph.animate(f([{top:'-1px'},{top:'calc(100% - 1px)'}]),opt),
p.animate(f([{marginBottom:-(H+parseFloat(ps.marginTop))+'px'},{marginBottom:ps.marginBottom}]),opt)];
x._a[0].finished.then(function(){if(x._s!==o)return;x._a.forEach(function(a){a.cancel()});ph.remove();if(!o)x.open=false}).catch(function(){})};
d.addEventListener('click',function(e){var t=e.target;if(!t.closest)return;var s=t.closest('#info details>summary'),b=t.closest('#info .ca'),q=!t.closest('a')&&t.closest('#info details[open]');
if(s){e.preventDefault();rv(s.parentNode,!sx(s.parentNode));return}
if(q){if(sx(q))rv(q,false);return} /* anywhere on an open box closes it */
if(!b)return;var g=b.dataset.g,a=[].slice.call(d.getElementById('info').querySelectorAll('details.'+g)),o=!a.every(sx);b.classList.toggle('o',o);a.forEach(function(x,i){setTimeout(function(){if(sx(x)!==o)rv(x,o)},i*30)})});
sy('pr');d.addEventListener('toggle',function(e){var x=e.target;if(x.tagName==='DETAILS'&&x.className)sy(x.className)},true);
var API='https://guestlist-eta.vercel.app/api/submit',f=d.querySelector('.qf');
if(f){
var started=Date.now(),btn=f.querySelector('button'),lab=btn.firstElementChild,st=f.querySelector('.st'),txt=lab.textContent,
FR=/^fr/.test(d.documentElement.lang),
fail=FR?'Pas envoyé. Écrivez plutôt à info@soundOFF.fm.':'Not sent. Write info@soundOFF.fm instead.';
f.addEventListener('submit',function(e){
e.preventDefault();
if(btn.disabled)return;
var o={form:'consult',started:started};
new FormData(f).forEach(function(v,k){o[k]=v});
btn.disabled=true;lab.textContent=FR?'___ENVOI__':'___SENDING__';st.textContent='';
fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)})
.then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(r.status===400&&j.error?j.error:fail)})})
.then(function(){f.innerHTML=FR?'<p>___REÇU___ Une confirmation s\'en vient dans votre boîte de réception.</p>':'<p>___RECEIVED___ A confirmation is on its way to your inbox.</p>'})
.catch(function(er){st.textContent=er.name==='TypeError'?fail:er.message;btn.disabled=false;lab.textContent=txt});
});
}
var im=d.getElementById('info'),vn=d.querySelector('body>.vn');
/* Blocks moved in the editor sit away from where the layout counts them, so the footer would meet the text early or late:
   --wb shifts the wrap's bottom edge to its last visible line (plus its own bottom padding). */
var fitw=function(){var wr=im&&im.querySelector('.wrap');if(!wr)return;im.style.removeProperty('--wb');var r=wr.getBoundingClientRect(),b=r.top+parseFloat(getComputedStyle(wr).paddingTop);
[].forEach.call(wr.children,function(c){var q=c.getBoundingClientRect();if(q.height&&q.bottom>b)b=q.bottom});
var v=Math.round(b+parseFloat(getComputedStyle(wr).paddingBottom)-r.bottom);if(v)im.style.setProperty('--wb',v+'px')};
if(im){fitw();addEventListener('resize',fitw);if(d.fonts)d.fonts.ready.then(fitw);new MutationObserver(function(m){if(m.some(function(x){return x.attributeName==='open'})){fitw();setTimeout(fitw,150)}}).observe(im,{subtree:true,attributes:true,attributeFilter:['open']})}
if(im&&vn&&CSS.supports('animation-timeline:scroll()')){var cc=d.createElement('div'),rq=0;cc.className='cl';var ks=d.createElement('style');d.head.appendChild(ks);cc.setAttribute('aria-hidden','true');cc.inert=true;d.body.insertBefore(cc,vn);
var bl=function(){rq=0;fitw();var k=im.cloneNode(true),w=d.createElement('div');
[].forEach.call(k.querySelectorAll('.ph,.ca'),function(e){e.remove()});
[].forEach.call(k.querySelectorAll('[data-gen] iframe'),function(e){var g=d.createElement('div');g.style.height=e.height+'px';e.replaceWith(g)}); /* the knockout copy keeps the preview's space but never loads it twice */
[].forEach.call(k.querySelectorAll('h1,details>p,.wrap>p,summary .lb>span'),function(e){var s=d.createElement('span');s.className='ln';while(e.firstChild)s.appendChild(e.firstChild);e.appendChild(s)});
w.appendChild(k);var mx=Math.max(0,d.documentElement.scrollHeight-innerHeight),wr=im.querySelector('.wrap'),s0=Math.min(mx,Math.max(0,wr?im.offsetHeight-wr.offsetHeight:0));
/* the text is sticky until the footer reaches it (s0 px of scroll), so the knockout copy holds still that long, then follows the page */
ks.textContent='@keyframes cs{0%{transform:none}'+(mx?(s0/mx*100).toFixed(3):0)+'%{transform:none}100%{transform:translateY('+(s0-mx)+'px)}}';cc.replaceChildren(w)};
var qb=function(){if(!rq){rq=1;requestAnimationFrame(bl)}};
addEventListener('resize',qb);
new MutationObserver(function(){qb();setTimeout(qb,150)}).observe(im,{subtree:true,attributes:true,attributeFilter:['open']});
if(d.fonts)d.fonts.ready.then(qb);bl()}
var nla=[].slice.call(d.querySelectorAll('header .navigation a,#book .hd .navigation a'));
if(nla.length&&d.querySelector('.wm')){var nt=[],nf=0,nw=0,R=d.documentElement,
nu=function(t){return 'url("data:image/svg+xml,'+encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='"+nw+"' height='"+nf+"' font-family='Arial,sans-serif' font-size='"+nf+"'>"+t+"</svg>")+'")'},
nv=function(h){var t='';nt.forEach(function(x,i){if(i!==h)t+=x});R.style.setProperty('--nv',nu(t))},
nmk=function(){var n0=nla[0],top;nf=parseFloat(getComputedStyle(n0).fontSize);top=innerHeight-nf;nw=innerWidth;nt=[];
d.querySelectorAll('header .navigation a').forEach(function(a){var n=[].filter.call(a.childNodes,function(x){return x.nodeType===3&&x.nodeValue.trim()})[0];if(!n)return;var r=d.createRange();r.selectNodeContents(n);var b=r.getBoundingClientRect();
nt.push("<text x='"+b.left.toFixed(1)+"' y='"+(b.top-top+.905*nf).toFixed(1)+"' textLength='"+b.width.toFixed(1)+"' lengthAdjust='spacingAndGlyphs'>"+n.nodeValue.trim().toUpperCase()+"</text>")});
R.dataset.nm='';R.style.setProperty('--nm',nu(nt.join('')));nv(-1)};
nmk();addEventListener('resize',nmk);
nla.forEach(function(a){var i=[].indexOf.call(a.parentNode.children,a);a.addEventListener('mouseenter',function(){nv(i)});a.addEventListener('mouseleave',function(){nv(-1)})})}
var bkE=d.getElementById('book');
if(bkE&&!CSS.supports('animation-timeline:view()')&&!matchMedia('(prefers-reduced-motion:reduce)').matches){var bkK=[].slice.call(bkE.querySelectorAll(':scope>h1,:scope>form')),bkR=0,
bkU=function(){bkR=0;var r=bkE.getBoundingClientRect(),H=innerHeight,p=Math.min(1,Math.max(0,(H-r.top)/Math.min(r.height,H))),e=1-Math.pow(1-p,3),w=innerWidth;
bkE.style.clipPath='inset('+(1-e)*.171875*w+'px 0 0 0)';bkK.forEach(function(k){k.style.transform=e<1?'translateY('+(1-e)*.08*w+'px)':''})};
addEventListener('scroll',function(){if(!bkR){bkR=1;requestAnimationFrame(bkU)}},{passive:true});addEventListener('resize',bkU);bkU()}
var eqs=[].slice.call(d.querySelectorAll('.eq'));
if(!eqs.length||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
var bars=eqs.map(function(e){return[].slice.call(e.children)});
var P={idleHold:500,idleFade:150,tapMs:180,holdMs:520,dragPx:6,dblMs:320,speedRef:1.4,
lowMove:.9,highMove:.9,midUp:.8,midDown:.8,jerkGain:.7,pressThud:.22,tickGain:.9,snareGain:.85,kickGain:1,droneGain:.5,
dragRange:260,touchScrollRef:25,dragWidth:.9,dragGain:1,scrollCurve:3.5,scrollRef:45,scrollGain:1,attack:.75,release:.45};
var N=10,lv=[],m=[],i,q;for(i=0;i<N;i++)lv[i]=m[i]=0;
var LOW=[1,.75,.4,0,0,0,0,0,0,0],HI=[0,0,0,0,0,0,.25,.7,1,.9],MID_UP=[0,0,0,0,.15,.8,1,.2,0,0],MID_DN=[0,0,0,.9,1,.45,0,0,0,0],
SNR=[0,0,0,.8,1,.8,.25,0,0,0],KCK=[1,.95,.6,.2,0,0,0,0,0,0],SUB=[1,.7,.15,0,0,0,0,0,0,0],
dk=Math.exp(P.scrollCurve)-1,
vx=0,vy=0,sp=0,psp=0,jerk=0,tick=0,snare=0,kick=0,thud=0,wh=0,wd=1,last=-1e9,mv=0,px=null,py=0,pt=0,
down=false,t0=0,x0=0,y0=0,drag=false,drone=false,droneE=0,dragE=0,dragC=0,lastTap=-9999,run=false,lastVol=-1;
function wake(){if(!run){run=true;requestAnimationFrame(loop)}}
addEventListener('pointermove',function(e){
var t=performance.now();
if(px!==null){
var dt=Math.max(8,t-pt),dx=e.clientX-px,dy=e.clientY-py,s=Math.hypot(dx,dy)/dt;
vx+=(cl(dx/dt/P.speedRef,-1,1)-vx)*.4;
vy+=(cl(-dy/dt/P.speedRef,-1,1)-vy)*.4;
sp=Math.max(sp*.8,cl(s/P.speedRef,0,1));
jerk=Math.max(jerk,cl(Math.abs(s-psp)/(P.speedRef*.85),0,1));
psp=s;mv=t;
}
px=e.clientX;py=e.clientY;pt=t;last=t;
if(down){
var dist=Math.hypot(e.clientX-x0,e.clientY-y0);
if(!drag&&dist>P.dragPx){drag=true;drone=false}
if(drag)dragC=cl((1-Math.exp(-dist/(P.dragRange*.4)))/(1-Math.exp(-2.5))*(N-1),0,N-1);
}
wake();
},{passive:true});
addEventListener('pointerdown',function(e){
var t=performance.now();
if(e.pointerType!=='mouse')px=null;down=true;drag=false;drone=false;t0=t;x0=e.clientX;y0=e.clientY;last=t;thud=P.pressThud;wake();
},{passive:true});
addEventListener('pointerup',function(){
var t=performance.now(),dur=t-t0;last=t;
if(down&&!drag&&!drone){
if(dur<P.tapMs){if(t-lastTap<P.dblMs){snare=1;lastTap=-9999}else{tick=1;lastTap=t}}
else if(dur<P.holdMs)kick=cl(.7+.3*(dur-P.tapMs)/(P.holdMs-P.tapMs),0,1);
}
down=drag=drone=false;wake();
},{passive:true});
addEventListener('pointercancel',function(){down=drag=drone=false},{passive:true});
var sy0=scrollY,crs=matchMedia('(pointer:coarse)').matches;addEventListener('scroll',function(){var dy=scrollY-sy0;sy0=scrollY;if(!crs||!dy)return;wh=Math.max(wh,1-Math.exp(-Math.abs(dy)/P.touchScrollRef));wd=dy>0?1:-1;last=performance.now();wake()},{passive:true});
addEventListener('wheel',function(e){
wh=Math.max(wh,1-Math.exp(-Math.abs(e.deltaY)/P.scrollRef));wd=e.deltaY>0?1:-1;last=performance.now();wake();
},{passive:true});
function loop(t){
if(down){last=t;if(!drag&&!drone&&t-t0>P.holdMs)drone=true}
var idle=t-last,vol=idle<P.idleHold?1:Math.max(0,1-(idle-P.idleHold)/P.idleFade);
if(t-mv>40)sp*=.7;
vx*=.8;vy*=.8;jerk*=.7;tick*=.65;snare*=.78;kick*=.85;thud*=.75;wh*=.82;
droneE+=((drone?1:0)-droneE)*.12;
dragE+=((drag?1:0)-dragE)*(drag?.3:.1);
var rt=Math.max(0,vx),lt=Math.max(0,-vx),up=Math.max(0,vy),dn=Math.max(0,-vy),peak=0,j,q;
for(i=0;i<N;i++){
var f=i/(N-1),g=(i-dragC)/P.dragWidth,tg=
P.highMove*rt*HI[i]+P.lowMove*lt*LOW[i]+P.midUp*up*MID_UP[i]+P.midDown*dn*MID_DN[i]
+P.jerkGain*jerk*HI[i]*.8+P.tickGain*tick*HI[i]+P.snareGain*snare*SNR[i]+P.kickGain*kick*KCK[i]+thud*KCK[i]*.8
+P.droneGain*droneE*SUB[i]*(.8+.2*sp)+P.dragGain*dragE*Math.exp(-g*g/2)*(.35+.65*sp)
+P.scrollGain*wh*wh*(.1+.9*(Math.exp(P.scrollCurve*(wd>0?f:1-f))-1)/dk);
tg=cl(tg*vol,0,1);
m[i]+=(tg-m[i])*(tg>m[i]?P.attack:P.release);lv[i]+=(m[i]-lv[i])*(m[i]>lv[i]?P.attack:P.release);
if(lv[i]>peak)peak=lv[i];
}
if(vol!==lastVol){for(q=0;q<eqs.length;q++)eqs[q].style.opacity=vol;lastVol=vol}
for(q=0;q<bars.length;q++)for(j=0;j<N;j++)bars[q][j].style.transform='scaleY('+(.09+.91*lv[j])+')';
if(vol>0||peak>.002)requestAnimationFrame(loop);else run=false;
}
for(q=0;q<eqs.length;q++)eqs[q].style.opacity=0;
})();

/* mini players: <div class="mp"><audio src></audio><button>▶</button><span class="mn"></span><span class="mb"><i></i></span><span class="mtm"></span></div> */
(function(){
var t=function(s){s=Math.floor(s||0);return Math.floor(s/60)+':'+('0'+s%60).slice(-2)};
document.addEventListener('click',function(e){
  var m=e.target.closest&&e.target.closest('.mp');if(!m)return;var a=m.querySelector('audio');if(!a||!a.getAttribute('src'))return;
  if(e.target.closest('.mb')){if(a.duration){var r=e.target.closest('.mb').getBoundingClientRect();a.currentTime=a.duration*(e.clientX-r.left)/r.width}return}
  if(!e.target.closest('button'))return;
  [].forEach.call(document.querySelectorAll('.mp audio'),function(o){if(o!==a)o.pause()});
  a.paused?a.play():a.pause();
});
['play','pause','ended','timeupdate','loadedmetadata'].forEach(function(ev){document.addEventListener(ev,function(e){
  var a=e.target;if(!a||a.tagName!=='AUDIO')return;var m=a.closest('.mp');if(!m)return;
  var b=m.querySelector('button'),i=m.querySelector('.mb i'),o=m.querySelector('.mtm');
  if(b){b.textContent=a.paused?'▶':'❚❚';b.setAttribute('aria-label',a.paused?'Play':'Pause')}
  if(i)i.style.width=(a.duration?a.currentTime/a.duration*100:0)+'%';
  if(o)o.textContent=t(a.currentTime)+(a.duration?' / '+t(a.duration):'');
},true)});
})();

/* listen switcher: each setlist's own links (Spotify, Apple Music, TIDAL) become tabs that show that service's preview player.
   The links stay in the setlist text, so the editor's link tool adds or changes a service. The row is site-made (data-gen), so the editor never saves it.
   Nothing loads from a service until the visitor taps its tab; after that, their pick opens by itself (localStorage sof-stream). */
(function(){
var SV=[
 {k:'spotify',n:'Spotify',h:152,m:/^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track)\/([A-Za-z0-9]+)/,e:function(r){return'https://open.spotify.com/embed/'+r[1]+'/'+r[2]}},
 {k:'apple',n:'Apple Music',h:175,m:/^https:\/\/music\.apple\.com\/(.+)$/,e:function(r){return'https://embed.music.apple.com/'+r[1]}},
 {k:'tidal',n:'TIDAL',h:200,m:/^https:\/\/(?:listen\.)?tidal\.com\/(?:browse\/)?(playlist|album|track)\/([A-Za-z0-9-]+)/,e:function(r){return'https://embed.tidal.com/'+r[1]+'s/'+r[2]}}
],pick=function(){try{return localStorage.getItem('sof-stream')}catch(e){return null}};
var build=function(x){
 var p=x.querySelector(':scope>p');if(!p||x.querySelector('[data-gen="listen"]'))return;
 var got=[];SV.forEach(function(s){[].some.call(p.querySelectorAll('a[href]'),function(a){var r=s.m.exec(a.getAttribute('href'));if(r){got.push({s:s,src:s.e(r)});return true}})});
 if(!got.length)return;
 var w=document.createElement('div');w.className='lsn';w.setAttribute('data-gen','listen');
 var t=document.createElement('div');t.className='lst';t.setAttribute('role','tablist');t.setAttribute('aria-label',/^fr/.test(document.documentElement.lang)?'Écouter un extrait sur':'Preview on');
 var f=document.createElement('div');f.className='lsf';
 got.forEach(function(g){var b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.dataset.k=g.s.k;b.dataset.src=g.src;b.dataset.h=g.s.h;b.textContent=g.s.n;b.setAttribute('aria-selected','false');t.appendChild(b)});
 w.appendChild(t);w.appendChild(f);p.parentNode.insertBefore(w,p.nextSibling);
};
var show=function(w,k){
 var b=w.querySelector('button[data-k="'+k+'"]');if(!b)return;
 [].forEach.call(w.querySelectorAll('button'),function(o){o.setAttribute('aria-selected',o===b?'true':'false')});
 var f=w.querySelector('.lsf'),i=f.querySelector('iframe');if(i&&i.getAttribute('src')===b.dataset.src)return;
 i=document.createElement('iframe');i.src=b.dataset.src;i.height=b.dataset.h;i.loading='lazy';i.title=b.textContent+' preview';
 i.setAttribute('allow','autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture');f.replaceChildren(i);
 dispatchEvent(new Event('resize')); /* the page's height changed: refit the sticky text and its knockout copy */
};
var open=function(x){if(x.closest('.cl'))return; /* the sticky-text knockout copy: its details fire toggle too, but it never plays */
 build(x);var w=x.querySelector('[data-gen="listen"]'),k=pick();if(w&&k)show(w,k)};
[].forEach.call(document.querySelectorAll('details.sl'),function(x){build(x);if(x.open)open(x)});
dispatchEvent(new Event('resize'));
document.addEventListener('toggle',function(e){var x=e.target;if(x.tagName==='DETAILS'&&x.classList.contains('sl')&&x.open)open(x)},true);
document.addEventListener('click',function(e){
 var b=e.target.closest&&e.target.closest('[data-gen="listen"] button');if(!b)return;
 try{localStorage.setItem('sof-stream',b.dataset.k)}catch(_){}
 show(b.closest('[data-gen="listen"]'),b.dataset.k);
});
})();
