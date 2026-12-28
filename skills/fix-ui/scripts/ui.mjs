import {createRequire} from 'node:module';
import {existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {spawnSync} from 'node:child_process';
import {measure,draw,hoverPaint} from './measure.mjs';

const runtime=[process.env.UI_PROOF_RUNTIME,
  ...['../runtime/','../../runtime/','../../../tools/ui-proof/'].map(p=>fileURLToPath(new URL(p,import.meta.url)))
].find(p=>p && existsSync(join(p,'node_modules','layout-guards','package.json')));
function deps() {
  if(!runtime) throw Error('Missing UI runtime. Set UI_PROOF_RUNTIME to the installed runtime directory.');
  return createRequire(resolve(runtime,'package.json'));
}
const save=(path,data)=>writeFileSync(path,JSON.stringify(data,null,2)+'\n',{flag:'wx'});

// Import this in existing authenticated tests to inspect precisely the open state.
export async function capture(page, options={}) {
  const {scope='body',gap,minTarget,exclude,align,target,axe=false,dir,name='state'}=options;
  const result=await page.evaluate(measure,{scope,gap,minTarget,exclude,align,target});
  const {checkLayout}=deps()('layout-guards/playwright');
  const guard=await checkLayout(page,{root:scope,exclude,touch:false});
  for(const failures of Object.values(guard.results)) {
    for(const {check,selector,px,side,culprit} of failures) {
      const detail={kind:check,selector,px,side,cause:culprit?.selector};
      const duplicate=check==='clippedContent' && result.findings.find(f=>
        f.kind==='control-clipped' && result.controls[f.ids[0]-1].selector===selector);
      if(duplicate) (duplicate.details??=[]).push(detail);
      else result.findings.push(detail);
    }
  }
  if(axe) {
    const source=deps()('axe-core').source;
    await page.evaluate(source);
    const a11y=await page.evaluate(async sel=>{
      const {violations,incomplete}=await window.axe.run(document.querySelector(sel),{
        runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
      return {violations:violations.map(v=>({kind:'axe/'+v.id,impact:v.impact,
        targets:v.nodes.map(n=>n.target)})),incomplete:incomplete.map(v=>v.id)};
    },scope);
    result.findings.push(...a11y.violations);
    result.axeIncomplete=a11y.incomplete;
  }
  if(dir) {
    if(!/^[\w.-]+$/.test(name)) throw Error('Use a simple capture name');
    mkdirSync(dir,{recursive:true});
    const path=join(dir,name);
    if(existsSync(path+'.json')||existsSync(path+'.png')||existsSync(path+'.boxes.png')) throw Error('Choose an unused capture name');
    const image=await page.screenshot({path:path+'.png',scale:'css'});
    if(options.before && target) {
      const paint=await page.evaluate(hoverPaint,{before:readFileSync(options.before,'base64'),
        after:image.toString('base64'),controls:result.controls,pairs:result.pairs,minimumGap:result.minimumGap});
      result.paintCheck=paint.skipped||'sampled';
      result.findings.push(...paint.findings);
    }
    save(path+'.json',result);
    const overlay=await page.evaluateHandle(draw,result);
    try {await page.screenshot({path:path+'.boxes.png'});}
    finally {await overlay.evaluate(el=>el.remove());await overlay.dispose();}
  }
  return result;
}

// Call around a same-document action. Keep only changes in geometry, row count or scroll.
// The result is deliberately free of text and network payloads.
export async function observe(page,{anchor,rows,ms=600},action) {
  if(!anchor || !Number.isFinite(ms) || ms<1 || ms>30000) throw Error('Provide anchor and a 1–30000 ms sampling window');
  const handle=await page.evaluateHandle(({anchor,rows})=>{
    const start=performance.now(), states=[];
    let id,last='',frames=0;
    function sample(){
      const el=document.querySelector(anchor), r=el?.getBoundingClientRect();
      const value={box:r?[r.x,r.y,r.width,r.height].map(Math.round):null,
        scroll:el?[el.scrollLeft,el.scrollTop,scrollY]:null,
        rows:rows?document.querySelectorAll(rows).length:undefined};
      const key=JSON.stringify(value);
      if(key!==last) states.push({ms:Math.round(performance.now()-start),...value});
      last=key; frames++; id=requestAnimationFrame(sample);
    }
    sample();
    return {stop(){cancelAnimationFrame(id);return {states,frames};}};
  },{anchor,rows});
  let trace;
  try {
    await action();
    await new Promise(resolve=>setTimeout(resolve,ms));
  } finally {
    try {trace=await handle.evaluate(h=>h.stop());}
    finally {await handle.dispose();}
  }
  if(trace.frames<2 || !trace.states.some(s=>s.box)) throw Error('Insufficient frames or anchor never appeared');
  return trace;
}

function integer(s,min,max){
  if(!/^\d+$/.test(s)|| Number(s)<min || Number(s)>max) throw Error('Expected '+min+'–'+max+', got '+s);
  return Number(s);
}
async function main(){
  const [cmd,...args]=process.argv.slice(2);
  if(!cmd || cmd==='--help'){
    console.log('ui.mjs scan URL [--scope CSS] [--target CSS] [--gap PX] [--min-target PX] [--widths 390,1440] [--breakpoints 768,1024] [--align CSS] [--exclude CSS] [--touch] [--axe] [--ready CSS] [--out DIR]\nui.mjs lint DESIGN.md\nui.mjs detect FILE_OR_URL');
    return;
  }
  if(cmd==='lint'||cmd==='detect'){
    if(args.length!==1||args[0].startsWith('-')) throw Error('Expected one path or URL');
    deps();
    const file=cmd==='lint'?'@google/design.md/dist/index.js':'impeccable/cli/bin/cli.js';
    const run=spawnSync(process.execPath,[join(runtime,'node_modules',file),cmd,...(cmd==='detect'?['--json']:[]),...args],
      {stdio:'inherit',env:{...process.env,DO_NOT_TRACK:'1'}});
    if(run.error)throw run.error;
    process.exitCode=run.status??2;
    return;
  }
  if(cmd!=='scan') throw Error('Unknown command '+cmd);
  const options=Object.fromEntries(['scope','gap','min-target','target','align','exclude','widths','height','breakpoints','ready','out'].map(k=>[k,{type:'string'}]));
  const {values:v,positionals:p}=parseArgs({args,allowPositionals:true,options:{...options,touch:{type:'boolean'},axe:{type:'boolean'}}});
  if(p.length!==1)throw Error('Expected one URL');
  const url=new URL(p[0]);
  if(!['http:','https:','file:'].includes(url.protocol)||url.username||url.password)throw Error('Use a web or file URL without credentials');
  const widths=new Set((v.widths??(v.touch?'320,390':'390,1440')).split(',').map(n=>integer(n,100,7680)));
  if(v.breakpoints) for(const s of v.breakpoints.split(',')){
    const b=integer(s,101,7679);widths.add(b-1);widths.add(b);widths.add(b+1);
  }
  const gap=v.gap==null?undefined:integer(v.gap,0,500);
  const minTarget=v['min-target']==null?undefined:integer(v['min-target'],1,500);
  const base=v.out?resolve(v.out):tmpdir();
  mkdirSync(base,{recursive:true});
  const dir=mkdtempSync(join(base,'ui-check-'));
  console.log(dir);
  const summary=[];
  const browser=await deps()('playwright').chromium.launch();
  try {
    for(const width of widths){
      const height=v.height?integer(v.height,100,7680):width<768?844:900;
      const context=await browser.newContext({viewport:{width,height},isMobile:!!v.touch,hasTouch:!!v.touch});
      try{
        const page=await context.newPage();
        page.setDefaultTimeout(10000);
        const response=await page.goto(url.href,{waitUntil:'domcontentloaded'});
        if(response && !response.ok()) throw Error('Page returned '+response.status());
        await page.locator(v.ready||v.scope||'body').waitFor({state:'visible'});
        await page.evaluate(()=>document.fonts.ready.then(()=>true));
        const subject=v.target?page.locator(v.target):null;
        if(subject) await subject.scrollIntoViewIfNeeded();
        const states=subject?(v.touch?['rest','focus']:['rest','hover','focus']):['rest'];
        let rest;
        for(const state of states) {
          if(state==='hover') await subject.hover();
          if(state==='focus'){
            await page.mouse.move(0,0);
            await subject.focus();
          }
          await page.evaluate(async ()=>{
            await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
            const active=document.getAnimations().filter(a=>a.effect?.getComputedTiming().endTime<=700);
            await Promise.race([Promise.allSettled(active.map(a=>a.finished)),new Promise(r=>setTimeout(r,750))]);
          });
          const name=width+'-'+state;
          const before=state==='hover'?join(dir,width+'-rest.png'):undefined;
          const r=await capture(page,{...v,dir,name,gap,minTarget,before,axe:v.axe && state==='rest'});
          if(state!=='rest' && !r.controls.some(c=>c.target && c[state]))throw Error('Could not verify '+state);
          const changes=[];
          if(!rest) rest=r;
          else for(const c of r.controls){
            const a=rest.controls.find(k=>k.selector===c.selector);
            if(a && ['x','y','w','h'].some(key=>Math.abs(c[key]-a[key])>0.5)) changes.push(c.id);
          }
          const clearances=r.pairs.map(p=>p.actual);
          summary.push({name,viewport:r.viewport,controls:r.controls.length,minimumGap:r.minimumGap,
            closestGap:clearances.length?clearances.reduce((a,b)=>Math.min(a,b)):null,paintCheck:r.paintCheck,
            gapSource:r.gapSource,excluded:r.excluded,findings:r.findings.length,changedControls:changes});
          console.log(JSON.stringify(summary.at(-1)));
        }
      }finally{await context.close();}
    }
    save(join(dir,'summary.json'),summary);
    if(summary.some(r=>r.findings||r.changedControls.length)) process.exitCode=1;
  }finally{await browser.close();}
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  main().catch(e=>{console.error(e.message);process.exitCode=2;});
