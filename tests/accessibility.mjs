// A separate audit pass. The normal smoke tests enforce the shipped CSP unchanged.
// A local axe-core module is injected in a fresh context for this test only.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const axe=process.env.AXE_PATH||require.resolve('axe-core/axe.min.js');
const file=new URL('../docs/index.html',import.meta.url);
const report={html:createHash('sha256').update(readFileSync(fileURLToPath(file))).digest('hex'),surfaces:[],errors:[]};
const b=await chromium.launch({headless:true,chromiumSandbox:process.platform!=='linux',executablePath:process.env.CHROME_PATH||undefined,
 args:['--disable-background-networking','--disable-sync','--disable-extensions',...(process.env.QUAY_SOFTWARE?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:[])]});
try{
 const context=await b.newContext({bypassCSP:true,offline:true,viewport:{width:800,height:600},reducedMotion:'reduce'});
 const p=await context.newPage();p.setDefaultTimeout(15000);
 p.on('pageerror',e=>report.errors.push(e.message));
 await p.goto(file.href);await p.waitForSelector('#back');await p.addScriptTag({path:axe});
 const check=async name=>{
  const result=await p.evaluate(async()=>{
   const r=await window.axe.run();
   const summarize=items=>items.map(q=>({id:q.id,impact:q.impact,nodes:q.nodes.map(n=>n.target.join(' '))}));
   return {axe:window.axe.version,violations:summarize(r.violations),incomplete:summarize(r.incomplete),focus:document.activeElement.id};
  });
  report.surfaces.push({name,...result});console.log(name,'focus',result.focus,'violations',result.violations.length,'review',result.incomplete.map(q=>q.id).join(','));
 };
 const active=()=>p.evaluate(()=>document.activeElement.id);
 assert.equal(await active(),'scene');assert.equal(await p.getByRole('main').count(),1);
 assert(await p.locator('#tips').isVisible());assert(await p.locator('#touchTip').isHidden());
 // Visible keyboard focus and contrast on bright backgrounds need independent checks.
 assert.equal(await p.locator('#announce[role=status]').count(),1);
 await p.keyboard.press('Tab');
 const ring=()=>p.evaluate(()=>{
   const el=document.activeElement,s=getComputedStyle(el);
   return el.matches(':focus-visible')&&s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2&&s.outlineColor!=='rgba(0, 0, 0, 0)';
 });
 assert(await ring(),'Keyboard focus ring missing');
 const {contrast,dimmed}=await p.evaluate(()=>{
   const color=x=>x.match(/[\d.]+/g).map(Number);
   const y=rgb=>rgb.slice(0,3).reduce((v,x,i)=>{
     const f=x/255;return v+[.2126,.7152,.0722][i]*(f<=.04045?f/12.92:((f+.055)/1.055)**2.4);
   },0);
   // Composite text and adjacent background independently. Each parent
   // applies its own opacity to its whole group before the next layer.
   const over=(fg,bg)=>{
     const a=fg[3]??1,b=(bg[3]??1)*(1-a);
     return [...fg.slice(0,3).map((v,i)=>(a*v+b*bg[i])/(a+b||1)),a+b];
   };
   const measure=sel=>{
     const el=document.querySelector(sel),white=[255,255,255,1];
     let ink=color(getComputedStyle(el).color),backdrop=[0,0,0,0];
     for(let n=el;n&&n!==document.body;n=n.parentElement){
       const style=getComputedStyle(n),bg=color(style.backgroundColor);
       ink=over(ink,bg);backdrop=over(backdrop,bg);
       ink[3]*=Number(style.opacity);backdrop[3]*=Number(style.opacity);
     }
     const a=y(over(ink,white))+.05,b=y(over(backdrop,white))+.05;
     return [sel,Math.round(100*Math.max(a,b)/Math.min(a,b))/100];
   };
   const contrast=['#count','#goal','#lamps','#run','#tips strong','#save'].map(measure);
   const ancestor=document.querySelector('#tips'),prior=ancestor.style.opacity;
   ancestor.style.opacity='0.2';
   const dimmed=measure('#tips strong')[1];
   ancestor.style.opacity=prior;
   return {contrast,dimmed};
 });
 report.contrast=contrast;report.dimmedControl=dimmed;
 assert(dimmed<4.5,'The HUD contrast check missed a deliberately faded parent');
 for(const [sel,ratio] of contrast)assert(ratio>=4.5,sel+' has insufficient HUD contrast on a white background ('+ratio+')');
 const run=p.locator('#run');
 report.forcedColors=[];
 for(const colorScheme of ['light','dark']){
  await p.emulateMedia({forcedColors:'active',colorScheme});
  await run.focus();
  const states=[];
  for(const pressed of [false,true]){
   assert(await ring());
   assert.equal(await run.getAttribute('aria-pressed'),String(pressed));
   const colors=await run.evaluate(el=>{
    const s=getComputedStyle(el);
    return {fill:s.backgroundColor,outline:s.outlineColor,ink:s.color};
   });
   assert.notEqual(colors.outline,colors.fill,'Focus indicator blends into Sprint');
   if(pressed)assert.equal(colors.outline,colors.ink);
   states.push(colors);
   await p.keyboard.press('Enter');
  }
  assert.notEqual(states[0].fill,states[1].fill);
  report.forcedColors.push({colorScheme,states});
 }
 await p.emulateMedia({forcedColors:'none'});
 await p.focus('#scene');await check('live');
 await p.locator('#help').press('Enter');
 assert(await p.getByRole('dialog',{name:'Send a walk.'}).isVisible());
 for(const id of ['help','close']){
  const button=p.locator('#'+id);
  const glyph=(await button.textContent()).trim();
  assert(glyph.length && (await button.getAttribute('aria-label')).includes(glyph));
 }
 assert.equal(await active(),'close');await check('help');
 await p.keyboard.press('Escape');assert.equal(await active(),'help');
 await p.locator('#back').press('Enter');assert.equal(await active(),'enter');
 assert.equal(await p.locator('output').getAttribute('aria-live'),'off');
 await check('picture');
 await p.locator('#enter').press('Enter');assert.equal(await active(),'scene');
 await p.locator('#stick').focus();await p.keyboard.down('Space');await p.waitForFunction(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));await p.keyboard.up('Space');
 await p.keyboard.press('Escape');assert.equal(await active(),'restore');await check('resume');
 await p.keyboard.press('Enter');assert.equal(await active(),'scene');
 await p.evaluate(()=>document.querySelector('#scene').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
 await p.waitForSelector('#failure');assert.equal(await active(),'retry');await check('failure');
 assert.deepEqual(report.errors,[]);
 assert.deepEqual(report.surfaces.flatMap(x=>x.violations),[]);
 report.pass=true;
}finally{
 await b.close();
 if(process.env.QUAY_TEST_OUTPUT){mkdirSync(process.env.QUAY_TEST_OUTPUT,{recursive:true});writeFileSync(resolve(process.env.QUAY_TEST_OUTPUT,'accessibility.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})}
}
