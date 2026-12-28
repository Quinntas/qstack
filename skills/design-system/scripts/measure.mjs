// Serialized into the page. Keep this function free of Node-side dependencies.
export function measure({scope = 'body', gap, minTarget, exclude, align, target}) {
  const scopeNodes = document.querySelectorAll(scope);
  if (scopeNodes.length !== 1) throw Error('Expected one scope, found ' + scopeNodes.length);
  const root = scopeNodes[0];
  const round = x => Math.round(x * 100) / 100;
  const box = r => ({x:round(r.left), y:round(r.top), w:round(r.width), h:round(r.height)});
  const rect = root.getBoundingClientRect();
  if (!root.checkVisibility({opacityProperty:true, visibilityProperty:true}) ||
      !rect.width || !rect.height || rect.bottom <= 0 || rect.right <= 0 ||
      rect.left >= innerWidth || rect.top >= innerHeight) throw Error('Scope is hidden or outside the viewport');
  function locator(el) {
    const parts = [];
    for(let e=el; e && e!==document.documentElement; e=e.parentElement) {
      if (e.id) { parts.unshift('#'+CSS.escape(e.id)); break; }
      const idx=Array.prototype.indexOf.call(e.parentElement.children,e)+1;
      parts.unshift(e.localName+':nth-child('+idx+')');
    }
    return parts.join(' > ');
  }
  const findings = [], controls = [], elements = [];
  const add = (kind, details) => findings.push({kind, ...details});
  let excluded=0;
  if (exclude) document.querySelector(exclude);
  if (document.documentElement.scrollWidth > innerWidth+1)
    add('page-overflow',{extra:document.documentElement.scrollWidth-innerWidth});
  const token = getComputedStyle(root).getPropertyValue('--control-gap').trim();
  let limit = gap;
  if (limit == null && /^\d*\.?\d+px$/.test(token)) limit = parseFloat(token);
  const sel='button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],[role=switch],[role=checkbox],[role=radio],[role=combobox],[role=link],[tabindex="0"]';
  const nodes = [...root.querySelectorAll(sel)];
  if (root.matches(sel)) nodes.unshift(root);
  const subject=target?document.querySelector(target):null;
  if (target && (!subject || !root.contains(subject))) throw Error('Missing target or target outside scope');
  if(subject && !nodes.includes(subject)) nodes.push(subject);
  for (const e of nodes) {
    const r=e.getBoundingClientRect();
    if(!e.checkVisibility({opacityProperty:true,visibilityProperty:true}) ||
      r.width<1 || r.height<1 || r.bottom<=0 || r.right<=0 || r.left>=innerWidth || r.top>=innerHeight) continue;
    if (exclude && e.closest(exclude)) { excluded++; continue; }
    const id=controls.length+1;
    const styles=getComputedStyle(e);
    const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    const centerHit=!!hit && (e.contains(hit) || hit.contains(e) && styles.pointerEvents==='none');
    const info={id,selector:locator(e),...box(r),centerHit,background:styles.backgroundColor,
      padding:styles.padding,outline:styles.outline,hover:e.matches(':hover'),focus:e.matches(':focus'),target:e===subject};
    controls.push(info);
    elements.push(e);
    if (!centerHit && !e.matches(':disabled,[aria-disabled=true]') && styles.pointerEvents!=='none')
      add('covered-center',{ids:[id],by:hit?locator(hit):null});
    if (minTarget && Math.min(r.width,r.height)<minTarget-0.25)
      add('target-size',{ids:[id],actual:[info.w,info.h],minimum:minTarget});
    if (r.left<-.5 || r.right>innerWidth+.5) add('outside-width',{ids:[id]});
    if (!e.matches('input,textarea,select') &&
        (e.scrollWidth>e.clientWidth+1 && /hidden|clip/.test(styles.overflowX) ||
         e.scrollHeight>e.clientHeight+1 && /hidden|clip/.test(styles.overflowY)))
      add('control-clipped',{ids:[id]});
  }
  if(target && !controls.some(c=>c.target)) throw Error('Target excluded or not rendered');
  const sorted=[...controls].sort((a,b)=>a.y-b.y);
  const pairs=[];
  for (const [i,a] of sorted.entries()) {
    for (let j=i+1;j<sorted.length;j++) {
      const b=sorted[j];
      if (b.y>a.y+a.h+Math.max(limit??0,64)) break;
      const dx=Math.max(b.x-a.x-a.w,a.x-b.x-b.w), dy=Math.max(b.y-a.y-a.h,a.y-b.y-b.h);
      if(dx>Math.max(limit??0,64) || (dx>=-.25 && dy>=-.25)) continue;
      const e=elements[a.id-1], f=elements[b.id-1];
      if(e.contains(f)||f.contains(e)) continue;
      const ids=[a.id,b.id];
      if(dx<-.25 && dy<-.25) add('overlap',{ids,depth:[round(-dx),round(-dy)]});
      else {
        const pair={ids,axis:dx>dy?'x':'y',actual:round(Math.max(0,dx,dy))};
        pairs.push(pair);
        if(limit!=null && pair.actual<limit-.25) add('gap',{...pair,minimum:limit});
        else if(limit==null && pair.actual<=.25) add('touching-review',pair);
      }
    }
  }
  if (align) {
    const list=Array.from(root.querySelectorAll(align)).filter(e=>e.getClientRects().length);
    if(list.length<2) throw Error('Alignment check needs at least two visible matches');
    const rtl=getComputedStyle(root).direction==='rtl';
    const starts=list.map(e=>round(e.getBoundingClientRect()[rtl?'right':'left']));
    if(Math.max(...starts)-Math.min(...starts)>1) add('misaligned-starts',{selectors:list.map(locator),starts});
  }
  return {viewport:[innerWidth,innerHeight],scope:box(rect),minimumGap:limit??null,pairs,
    gapSource:gap!=null?'explicit':limit!=null?'--control-gap':'unverified',excluded,controls,findings};
}

// Estimate continuous paint extending from a hovered control into the measured clearance.
// Decode in an off-DOM canvas. Never send the page images to a service.
export async function hoverPaint({before,after,controls,pairs,minimumGap}) {
  async function pixels(b64) {
    const data=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    const img=await createImageBitmap(new Blob([data],{type:'image/png'}));
    const {width,height}=img;
    const ctx=new OffscreenCanvas(width,height).getContext('2d');
    ctx.drawImage(img,0,0);
    img.close();
    return ctx.getImageData(0,0,width,height);
  }
  const [a,b]=await Promise.all([pixels(before),pixels(after)]);
  if(a.width!==b.width||a.height!==b.height||a.width!==innerWidth||a.height!==innerHeight)
    return {skipped:'Screenshot and viewport dimensions differ',findings:[]};
  const target=controls.find(c=>c.target);
  const findings=[];
  for(const {ids,axis,actual} of pairs) {
    if(!ids.includes(target.id) || actual<1 || actual>64)continue;
    const neighbor=controls.find(c=>c.id===ids.find(id=>id!==target.id));
    const [u,v,s,t]=axis==='x'?['x','y','w','h']:['y','x','h','w'];
    const low=Math.max(0,Math.ceil(Math.max(target[v],neighbor[v])));
    const high=Math.min(v==='x'?a.width:a.height,Math.floor(Math.min(target[v]+target[t],neighbor[v]+neighbor[t])));
    if(high-low<6)continue;
    const dir=target[u]<neighbor[u]?1:-1;
    const edge=dir===1?Math.round(target[u]+target[s]):Math.round(target[u])-1;
    let extent=0;
    for(;extent<Math.floor(actual);extent++){
      const p=edge+extent*dir;
      if(p<0||p>=(u==='x'?a.width:a.height)) break;
      let changed=0;
      for(let q=low;q<high;q++){
        const i=4*(u==='x'?q*a.width+p:p*a.width+q);
        if(Math.max(...[0,1,2].map(k=>Math.abs(a.data[i+k]-b.data[i+k])))>=6)changed++;
      }
      if(changed<(high-low)*.5)break;
    }
    const remaining=Math.round((actual-extent)*100)/100;
    if(extent>0 && (minimumGap==null || remaining<minimumGap-.25))
      findings.push({kind:'hover-paint-review',ids,axis,boxGap:actual,changedPixels:extent,estimatedClearance:remaining});
  }
  return {findings};
}

// Draw controls on a transparent canvas. Calling code removes it even on a screenshot error.
export function draw({controls,findings}) {
  const canvas=document.createElement('canvas');
  canvas.width=innerWidth; canvas.height=innerHeight;
  canvas.setAttribute('aria-hidden','true');
  canvas.style.cssText='all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important';
  (document.querySelector('dialog:modal')||document.body).append(canvas);
  const ctx=canvas.getContext('2d');
  const flagged=new Set(findings.flatMap(f=>f.ids||[]));
  ctx.font='bold 12px monospace';
  for(const {id,x,y,w,h} of controls){
    const color=flagged.has(id)?'#c31a40':'#00796c';
    ctx.fillStyle=color+'22';ctx.fillRect(x,y,w,h);
    ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.strokeRect(x,y,w,h);
    ctx.fillStyle=color;ctx.fillRect(x,Math.max(0,y-15),String(id).length*8+5,15);
    ctx.fillStyle='white';ctx.fillText(String(id),x+2,Math.max(0,y-15)+12);
  }
  return canvas;
}
