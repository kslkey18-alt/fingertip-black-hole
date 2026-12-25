import {open} from '../harness/page.mjs';
const T=(n,c,x='')=>console.log(c?'PASS':'FAIL',n,x);
const p=open(412,892,{dpr:2});p.step(8);const W=p.w;const st=()=>p.w.eval('0');
// expose nothing: read state through the DOM only
T('starts',p.errors.length===0&&p.hidden('fatal'));
const w0=p.text('where');
// tap on the disc
p.ptr('pointerdown',120,470);p.step(3);p.ptr('pointerup',120,470);p.step(2);T('tap places spot',!p.hidden('ray')&&p.text('rayText').includes('光斑'),p.text('rayText'));
p.step(60);p.dump('/tmp/q1');
p.ptr('pointerdown',195,340);p.step(2);p.ptr('pointerup',195,340);p.step(2);T('tap shadow',p.text('rayText').includes('黑洞'),p.text('rayText'));p.dump('/tmp/q2');
p.ptr('pointerdown',300,160);p.step(2);p.ptr('pointerup',300,160);p.step(2);T('tap sky',p.text('rayText').includes('星光'),p.text('rayText'));p.dump('/tmp/q3');
// tags
p.click('bTags');T('ray card closes',p.hidden('ray'));let t0=performance.now();p.step(45);T('tags shown',p.d.querySelectorAll('#tags span').length>=4,[...p.d.querySelectorAll('#tags span')].map(s=>s.textContent).join(' | ')+' '+(performance.now()-t0|0)+'ms');p.dump('/tmp/q4');p.click('bTags');
// pinch
p.ptr('pointerdown',150,400,1);p.ptr('pointerdown',260,400,2);for(let i=1;i<=20;i++){p.ptr('pointermove',150-4*i,400,1);p.ptr('pointermove',260+4*i,400,2);p.step(1);}p.ptr('pointerup',70,400,1);p.ptr('pointerup',340,400,2);p.step(3);
T('pinch out moves closer',parseFloat(p.text('where').match(/[\d.]+/)[0])<15,p.text('where'));p.step(20);p.dump('/tmp/q5');
// drag
const before=p.gl.calls.draw;p.ptr('pointerdown',200,400);for(let i=1;i<=15;i++){p.ptr('pointermove',200,400+i*8);p.step(1);}p.ptr('pointerup',200,520);p.step(40);p.dump('/tmp/q6');
T('no GL errors',p.gl.getError()===0);T('no page errors',p.errors.length===0,p.errors[0]||'');
