import {open} from '../harness/page.mjs';
const T=(n,c,x='')=>console.log(c?'PASS':'FAIL',n,x);const p=open(412,892,{dpr:2});p.step(6);
const part=process.argv[2];
if(part==='fall'){
  p.click('bFall');T('dock hides, HUD shows',p.hidden('dock')&&!p.hidden('hud'));const seen=new Set();let i=0,n=0;const marks=[150,420,900];
  let crossed=0,last='';for(n=0;n<3000;n++){p.step(1,33);const s=p.text('say');if(s!==last){console.log((n*.033).toFixed(1)+'s',s,'|',p.text('hudDistName'),p.text('hudDist'),'|',p.text('hudTime'));last=s;if(i<7&&n>70)p.dump('/tmp/f'+(i++));}if(p.text('back').startsWith('重新'))break;}
  p.step(20,33);p.dump('/tmp/f'+i);T('ends inside',p.text('hudDistName').includes('越过'),p.text('hudDist'));p.click('back');p.step(60,33);T('returns',!p.hidden('dock')&&p.hidden('hud'),p.text('where'));
}else if(part==='panels'){
  p.click('bTune');p.step(2);p.dump('/tmp/g0');const set=(id,v)=>{const e=p.d.getElementById(id);e.value=v;e.dispatchEvent(new p.w.Event('input'))};set('spin',0);set('temp',80);p.step(20);T('sliders',p.text('spinOut')==='不转',p.text('spinOut')+' '+p.text('tempOut'));p.dump('/tmp/g1');set('spin',100);p.step(5);console.log(p.text('spinOut'));set('spin',50);console.log(p.text('spinOut'));set('rate',0);T('pause',p.text('rateOut')==='暂停');set('spin',74);set('temp',33);set('rate',45);
  p.click('tDisk');p.step(90);p.click('bTags');p.step(30);p.dump('/tmp/g2');p.click('bTags');p.click('tDisk');p.click('bView');[...p.d.querySelectorAll('#views button')].find(b=>b.dataset.v==='scope').dispatchEvent(new p.w.MouseEvent('click',{bubbles:true}));p.step(200);p.dump('/tmp/g3');T('scope note',p.text('viewNote').includes('事件视界'));
}else{
  p.click('bInfo');p.step(50);p.dump('/tmp/h0');T('sheet open, dock hidden',!p.hidden('sheet')&&p.hidden('dock'));p.click('check');const t=performance.now();p.step(6);for(const r of p.d.querySelectorAll('.res'))console.log('  ',r.textContent);T('self-check all ok',p.d.querySelectorAll('.res').length===6&&!p.d.querySelector('.bad'),(performance.now()-t|0)+'ms '+p.text('checkOut').slice(-60));p.dump('/tmp/h1');p.click('sheetClose');p.step(40);T('sheet closes',p.hidden('sheet')&&!p.hidden('dock'));
}
T('no errors',p.errors.length===0&&p.gl.getError()===0,p.errors[0]||'');
