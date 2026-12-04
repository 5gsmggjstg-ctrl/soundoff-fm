(function(){
var d=document,t=d.getElementById('tip'),cl=function(v,a,b){return v<a?a:v>b?b:v};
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
var sy=function(g){var o=d.querySelector('#info details.'+g+'[open]');[].forEach.call(d.querySelectorAll('.ca[data-g="'+g+'"]'),function(b){b.classList.toggle('o',!!o)})};
d.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.ca');if(!b)return;var g=b.dataset.g,o=!d.querySelector('#info details.'+g+'[open]');[].forEach.call(d.querySelectorAll('#info details.'+g),function(x){x.open=o});sy(g)});
d.addEventListener('toggle',function(e){var x=e.target;if(x.tagName==='DETAILS'&&x.className)sy(x.className)},true);
var bk=d.getElementById('book');
if(bk&&d.body.classList.contains('s')&&window.IntersectionObserver){bk.classList.add('door');new IntersectionObserver(function(r){var e=r[0];if(e.isIntersecting)bk.classList.add('shut');else if(e.boundingClientRect.top>0)bk.classList.remove('shut')},{threshold:[0,.05]}).observe(bk)}
var API='https://guestlist-eta.vercel.app/api/submit',f=d.querySelector('.qf');
if(f){
var started=Date.now(),btn=f.querySelector('button'),lab=btn.firstElementChild,st=f.querySelector('.st'),txt=lab.textContent,
fail='Not sent. Write info@soundOFF.fm instead.';
f.addEventListener('submit',function(e){
e.preventDefault();
if(btn.disabled)return;
var o={form:'consult',started:started};
new FormData(f).forEach(function(v,k){o[k]=v});
btn.disabled=true;lab.textContent='___SENDING__';st.textContent='';
fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)})
.then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(r.status===400&&j.error?j.error:fail)})})
.then(function(){f.innerHTML='<p>___RECEIVED___ A confirmation is on its way to your inbox.</p>'})
.catch(function(er){st.textContent=er.name==='TypeError'?fail:er.message;btn.disabled=false;lab.textContent=txt});
});
}
var eqs=[].slice.call(d.querySelectorAll('.eq'));
if(!eqs.length||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
var bars=eqs.map(function(e){return[].slice.call(e.children)});
var P={idleHold:1200,idleFade:300,tapMs:180,holdMs:520,dragPx:6,dblMs:320,speedRef:1.4,
lowMove:.9,highMove:.9,midUp:.8,midDown:.8,jerkGain:.7,pressThud:.22,tickGain:.9,snareGain:.85,kickGain:1,droneGain:.5,
dragRange:260,dragWidth:.9,dragGain:1,scrollCurve:3.5,scrollRef:45,scrollGain:1,attack:.5,release:.08};
var N=10,lv=[],i,q;for(i=0;i<N;i++)lv[i]=0;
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
down=true;drag=false;drone=false;t0=t;x0=e.clientX;y0=e.clientY;last=t;thud=P.pressThud;wake();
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
addEventListener('wheel',function(e){
wh=Math.max(wh,1-Math.exp(-Math.abs(e.deltaY)/P.scrollRef));wd=e.deltaY>0?1:-1;last=performance.now();wake();
},{passive:true});
function loop(t){
if(down){last=t;if(!drag&&!drone&&t-t0>P.holdMs)drone=true}
var idle=t-last,vol=idle<P.idleHold?1:Math.max(0,1-(idle-P.idleHold)/P.idleFade);
if(t-mv>90)sp*=.88;
vx*=.95;vy*=.95;jerk*=.8;tick*=.72;snare*=.86;kick*=.92;thud*=.85;wh*=.92;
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
lv[i]+=(tg-lv[i])*(tg>lv[i]?P.attack:P.release);
if(lv[i]>peak)peak=lv[i];
}
if(vol!==lastVol){for(q=0;q<eqs.length;q++)eqs[q].style.opacity=vol;lastVol=vol}
for(q=0;q<bars.length;q++)for(j=0;j<N;j++)bars[q][j].style.transform='scaleY('+(.09+.91*lv[j])+')';
if(vol>0||peak>.002)requestAnimationFrame(loop);else run=false;
}
for(q=0;q<eqs.length;q++)eqs[q].style.opacity=0;
})();
