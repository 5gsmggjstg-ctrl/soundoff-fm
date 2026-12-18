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
var sm=x.querySelector('summary'),mz=function(){return[x.offsetHeight,sm.offsetTop,sm.offsetHeight]};x.open=false;var c=mz();x.open=true;var q=mz(),ab=getComputedStyle(sm).position==='absolute'; /* closed and open sizes, so every box starts and ends level */
var ps=getComputedStyle(p),H=p.offsetHeight,ph=p.querySelector('.ph');if(!ph){ph=d.createElement('i');ph.className='ph';p.appendChild(ph)}
var f=function(k){return o?k:k.slice().reverse()},opt={duration:IN,easing:EZ,fill:'both'};
x._a=[p.animate(f([{clipPath:'inset(0 0 100% 0)'},{clipPath:'inset(0 0 0% 0)'}]),opt),ph.animate(f([{top:'-1px'},{top:'calc(100% - 1px)'}]),opt),
p.animate(f([{marginBottom:(parseFloat(ps.marginBottom)-(q[0]-c[0]))+'px'},{marginBottom:ps.marginBottom}]),opt)];
if(ab)x._a.push(sm.animate(f([{top:c[1]+'px',height:c[2]+'px',bottom:'auto'},{top:q[1]+'px',height:q[2]+'px',bottom:'auto'}]),opt)); /* a step's bar grows with its box instead of snapping */
x._a[0].finished.then(function(){if(x._s!==o)return;x._a.forEach(function(a){a.cancel()});ph.remove();if(!o)x.open=false}).catch(function(){})};
d.addEventListener('click',function(e){var t=e.target;if(!t.closest)return;var s=t.closest('#info details>summary'),b=t.closest('#info .ca'),q=!t.closest('a')&&t.closest('#info details[open]');
if(s){e.preventDefault();rv(s.parentNode,!sx(s.parentNode));return}
if(q){if(sx(q))rv(q,false);return} /* anywhere on an open box closes it */
if(!b)return;var g=b.dataset.g,a=[].slice.call(d.getElementById('info').querySelectorAll('details.'+g)),o=!a.every(sx);b.classList.toggle('o',o);a.forEach(function(x,i){setTimeout(function(){if(sx(x)!==o)rv(x,o)},i*30)})});
/* Reader view: a hidden plain copy of each fold (name, description, text, links) before it, since Safari Reader shows folds as bare "Details" */
[].forEach.call(d.querySelectorAll('#info details'),function(x){var sm=x.querySelector('summary'),p=x.querySelector('p'),l=sm&&sm.querySelector('.lb');if(!sm||!p)return;var o=x.previousElementSibling;if(o&&o.classList.contains('rd'))o.remove(); /* never doubled, even if a saved page kept an old copy */
var r=d.createElement('div'),h=d.createElement('h2'),c=p.cloneNode(true);r.className='rd';h.textContent=l?l.dataset.t:sm.textContent;r.appendChild(h);
if(sm.dataset.tip&&x.classList.contains('sl')){var q=d.createElement('p');q.textContent=sm.dataset.tip;r.appendChild(q)}
[].forEach.call(c.querySelectorAll('.ph,.rd'),function(e){e.remove()});c.removeAttribute('class');r.appendChild(c);x.parentNode.insertBefore(r,x)});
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
if(im&&vn){var cc=d.createElement('div'),rq=0,st=!CSS.supports('animation-timeline:scroll()'),sk={s0:0,w:null,v:null}, /* st: no scroll timelines (older Safari): script moves the copy */
sm=function(){if(!sk.w)return;var y=Math.max(0,scrollY-sk.s0);sk.w.style.transform=y?'translateY('+(-y)+'px)':'';if(sk.v)sk.v.style.transform=y?'translateY('+y+'px)':''};
if(st)addEventListener('scroll',sm,{passive:true});cc.className='cl';var ks=d.createElement('style');d.head.appendChild(ks);cc.setAttribute('aria-hidden','true');cc.inert=true;d.body.insertBefore(cc,vn);
var bl=function(){rq=0;fitw();var k=im.cloneNode(true),w=d.createElement('div');
[].forEach.call(k.querySelectorAll('.ph,.ca'),function(e){e.remove()});
[].forEach.call(k.querySelectorAll('[data-gen] iframe'),function(e){var g=d.createElement('div');g.style.height=e.height+'px';e.replaceWith(g)}); /* the knockout copy keeps the preview's space but never loads it twice */
[].forEach.call(k.querySelectorAll('h1,details>p,.wrap>p,summary .lb>span'),function(e){var s=d.createElement('span');s.className='ln';while(e.firstChild)s.appendChild(e.firstChild);e.appendChild(s)});
w.appendChild(k);var mx=Math.max(0,d.documentElement.scrollHeight-innerHeight),wr=im.querySelector('.wrap'),s0=Math.min(mx,Math.max(0,wr?im.offsetHeight-wr.offsetHeight:0));
/* the text is sticky until the footer reaches it (s0 px of scroll), so the knockout copy holds still that long, then follows the page */
var pc=mx?(s0/mx*100).toFixed(3):0;
ks.textContent='@keyframes cs{0%{transform:none}'+pc+'%{transform:none}100%{transform:translateY('+(s0-mx)+'px)}}'+
 '@keyframes cv{0%{transform:none}'+pc+'%{transform:none}100%{transform:translateY('+(mx-s0)+'px)}}';cc.replaceChildren(w);
sk.s0=s0;sk.w=st?w:null;sk.v=null;
try{ /* the record shows only on the text's lines: a copy of it (held still against the text's scroll) under a mask of those lines */
w.style.position='relative';var wb=w.getBoundingClientRect(),rs='';
[].forEach.call(k.querySelectorAll('.ln'),function(e){var z=e.closest('details:not([open])');if(z&&!e.closest('summary'))return; /* a closed step's text isn't shown */
 [].forEach.call(e.getClientRects(),function(q){rs+="<rect x='"+(q.left-wb.left).toFixed(1)+"' y='"+(q.top-wb.top).toFixed(1)+"' width='"+q.width.toFixed(1)+"' height='"+q.height.toFixed(1)+"'/>"})});
var vm=d.createElement('div'),vv=vn.cloneNode(true),u='url("data:image/svg+xml,'+encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='"+Math.ceil(w.offsetWidth)+"' height='"+Math.ceil(w.offsetHeight)+"'>"+rs+"</svg>")+'") 0 0/100% 100% no-repeat';
vm.className='vm';vm.style.webkitMask=u;vm.style.mask=u;
vv.style.top=(vn.getBoundingClientRect().top-cc.getBoundingClientRect().top-w.offsetTop)+'px'; /* in the copy's own, unscrolled place */
vm.appendChild(vv);w.appendChild(vm);if(st)sk.v=vv}catch(_){}
sm()};
var qb=function(){if(!rq){rq=1;requestAnimationFrame(bl)}};
addEventListener('resize',qb);
new MutationObserver(function(){qb();setTimeout(qb,150)}).observe(im,{subtree:true,attributes:true,attributeFilter:['open']});
if(d.fonts)d.fonts.ready.then(qb);bl()}
/* needle drop: after 12s without input the full record fades in and a tonearm cutout lowers onto it (styles: .na, .idle) */
if(vn&&window.top===window){var na=d.createElementNS('http://www.w3.org/2000/svg','svg'),it=0,
idle=function(){d.documentElement.classList.add('idle')},
wake=function(){clearTimeout(it);d.documentElement.classList.remove('idle');it=setTimeout(idle,12000)};
na.setAttribute('class','na');na.setAttribute('viewBox','0 0 1280 220');na.setAttribute('aria-hidden','true');
na.innerHTML='<g><g class="hd"><circle cx="1214" cy="34" r="30"/><rect x="1240" y="22" width="42" height="24" rx="4"/>'+
 '<path d="M1214 34 C1170 60 1120 70 1080 96 C1062 108 1052 120 1046 132" fill="none" stroke-width="9" stroke-linecap="round"/>'+
 '<path d="M1036 124 L1066 138 L1052 168 L1018 156 Z"/><path d="M1026 160 L1021 176 L1031 176 L1034 163 Z"/></g></g>';
d.body.insertBefore(na,d.querySelector('body>.cl')||vn.nextSibling); /* under the knockout text, so the text stays readable */
['pointermove','pointerdown','scroll','keydown','wheel','touchstart'].forEach(function(n){addEventListener(n,wake,{passive:true})});
wake()}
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
if(bkE&&d.querySelector('.p header')){var bkq=0,bkC=function(){bkq=0;d.documentElement.classList.toggle('bk',bkE.getBoundingClientRect().top<innerHeight-12)}; /* the booking section is behind the bottom menu */
addEventListener('scroll',function(){if(!bkq){bkq=1;requestAnimationFrame(bkC)}},{passive:true});addEventListener('resize',bkC);bkC()}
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
