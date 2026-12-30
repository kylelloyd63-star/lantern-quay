// Real browser checks on loopback HTTPS and direct files. Does not contact Pages.
// Use your installed Playwright and browser, or supply PLAYWRIGHT_PATH and CHROME_PATH.
import {createRequire} from 'node:module';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:https';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {inflateSync,crc32} from 'node:zlib';
import assert from 'node:assert/strict';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const home=fileURLToPath(new URL('../docs/',import.meta.url));
const scratch=mkdtempSync(join(tmpdir(),'quay-check-'));
const keep=process.env.QUAY_TEST_OUTPUT;
const output=keep?resolve(keep):scratch;
if(keep){mkdirSync(output,{recursive:true});assert(!existsSync(join(output,'browser.json')),'Use a new output directory')}
const sha=b=>createHash('sha256').update(b).digest('hex');
const card=n=>readFileSync(join(home,'cards',n));
const report={html:sha(readFileSync(join(home,'index.html'))),tests:[],errors:[]};
function ok(check,details={}){report.tests.push({check,...details});console.log('PASS',check)}
// Decode the writer's two PNG filters, then composite each replacement rectangle.
// State records and CRCs alone cannot tell us whether the harbor actually drew.
function paintPatch(raw,x,y,w,h,image,stride){
  const row=4*w;
  for(let j=0;j<h;j++){
    const offset=j*(row+1),filter=raw[offset];
    assert(filter===1||filter===2,'Unexpected filter from the postcard writer');
    const base=1+offset;
    for(let i=0;i<row;i++){
      const delta=filter===1?(i<4?0:raw[base+i-4]):(j?raw[base+i-row-1]:0);
      raw[base+i]=(raw[base+i]+delta)&255;
    }
    raw.copy(image,((j+y)*stride+x)*4,base,base+row);
  }
}
function signature(image,w,h){
  const sample=[],colors=new Set();
  for(let y=2;y<h;y+=5)for(let x=2;x<w;x+=5){
    const i=(y*w+x)*4;
    assert.equal(image[i+3],255,'Expected an opaque harbor');
    colors.add((image[i]>>4)*256+(image[i+1]>>4)*16+(image[i+2]>>4));
    sample.push(image[i],image[i+1],image[i+2]);
  }
  return {colors:colors.size,sample};
}
function parse(b){
  const width=b.readUInt32BE(16),height=b.readUInt32BE(20);
  assert((width===640&&height===360)||(width===480&&height===270));
  const rgba=Buffer.alloc(width*height*4);
  let x,y,first,last,colors=0;
  assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  let i=8,w,h,k=0,rows,full=0,patches=0;
  while(i<b.length){
    const e=i+8+b.readUInt32BE(i),t=b.toString('ascii',i+4,i+8);
    assert.equal(crc32(b.subarray(i+4,e)),b.readUInt32BE(e));
    if(t==='fcTL'){
      w=b.readUInt32BE(i+12);h=b.readUInt32BE(i+16);
      x=b.readUInt32BE(i+20);y=b.readUInt32BE(i+24);
      assert(x+w<=width&&y+h<=height&&w>0&&h>0);
      if(w===width&&h===height)full++;
      if(w===1&&h===1)patches++;
    }
    if(t==='IDAT'||t==='fdAT'){
      const size=h*(1+4*w);
      const raw=inflateSync(b.subarray(i+(t==='fdAT'?12:8),e),{maxOutputLength:size});
      assert.equal(raw.length,size);
      paintPatch(raw,x,y,w,h,rgba,width);
      if(k===0||k===12||k===23){
        const s=signature(rgba,width,height);colors=Math.max(colors,s.colors);
        if(k===0)first=s.sample;if(k===23)last=s.sample;
      }
      k++;
    }
    if(t==='tEXt'){
      const meta=b.toString('ascii',i+8,e);assert(meta.startsWith('PlayablePNG\0harbor-v1/'));
      rows=JSON.parse(meta.slice(meta.indexOf('[')));
    }
    i=e+4;
  }
  assert.equal(i,b.length);assert.equal(k,24);assert.equal(rows.length,24);
  assert(colors>=70,'The animated postcard has no detailed scene');
  const change=last.reduce((n,v,i)=>n+Math.abs(v-first[i]),0)/last.length;
  if(Math.abs(rows[0][2]-rows[23][2])>.5||Math.abs(rows[0][1]-rows[23][1])>1)
    assert(change>3,'Moving views have a frozen picture');
  return {rows,full,patches,colors};
}
async function run(){
  const key='key.pem',cert='cert.pem';
  execFileSync(process.env.OPENSSL||'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout',key,'-out',cert],{stdio:'pipe',cwd:scratch});
  const server=createServer({key:readFileSync(join(scratch,key)),cert:readFileSync(join(scratch,cert))},(req,res)=>{
    let name=new URL(req.url,'https://localhost').pathname.slice(1)||'index.html';
    if(!['index.html','cards/Lantern-Quay.png','cards/Pier-Walk.png','previews/market.jpg','previews/pier.jpg'].includes(name)){
      res.writeHead(404);res.end();return;
    }
    res.writeHead(200,{'Content-Type':name.endsWith('html')?'text/html; charset=utf-8':name.endsWith('.png')?'image/png':'image/jpeg','Cache-Control':'no-store'});
    res.end(readFileSync(join(home,name)));
  });
  let b;
  try{
    server.keepAliveTimeout=65000;
    await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});
    const https='https://127.0.0.1:'+server.address().port+'/',file=pathToFileURL(join(home,'index.html')).href;
    b=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,chromiumSandbox:process.platform==='darwin'||process.platform==='win32',args:['--disable-background-networking','--disable-sync','--disable-extensions',...(process.env.QUAY_SOFTWARE?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:[])]});
    report.browser=b.version();report.platform=process.platform;report.node=process.version;
    const open=async(base,params='',options={})=>{
      const ctx=await b.newContext({ignoreHTTPSErrors:true,acceptDownloads:true,viewport:{width:800,height:600},offline:base===file,...options});
      await ctx.route('**/*',async r=>{
        let x=r.request().url();
        if(x.startsWith(https)||x.startsWith('file:')||x.startsWith('blob:')||x.startsWith('data:'))return r.continue();
        report.errors.push('Unexpected network request');return r.abort();
      });
      const p=await ctx.newPage();p.setDefaultTimeout(45000);
      p.on('pageerror',e=>report.errors.push(e.message));p.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,145))});
      await p.goto(base+params);
      if(options.javaScriptEnabled!==false)await p.waitForSelector('#back');
      return p;
    };
    const click=(p,id)=>p.locator('#'+id).click();
    const state=(p,id)=>p.locator('#'+id).textContent();
    const focus=p=>p.evaluate(()=>document.activeElement.id);
    const snap=async(p,name)=>{if(keep)await p.screenshot({path:join(output,name+'.png')})};
    const download=async p=>{
      const [d]=await Promise.all([p.waitForEvent('download',{timeout:120000}),click(p,'save')]);
      assert.equal(await d.failure(),null);
      const bytes=readFileSync(await d.path());
      return {name:d.suggestedFilename(),bytes};
    };
    const load=async(p,name,bytes)=>{
      await p.setInputFiles('#input',{name,mimeType:'image/png',buffer:bytes});
      await p.waitForSelector('#work',{state:'hidden'});
    };
    for(const [route,name] of [['market','Lantern-Quay.png'],['pier','Pier-Walk.png']]){
      const path='?walk='+route;
      const local=await open(file,path);let downloads=0;local.on('download',()=>downloads++);
      await click(local,'back');await click(local,'save');
      assert.equal(local.url(),file+path);assert((await state(local,'announce')).includes('docs/cards/'+name));
      assert.equal(downloads,0);assert.equal(await local.locator('#hero').isVisible(),true);
      if(route==='market')await snap(local,'offline');
      await local.context().close();
      const p=await open(https,path);
      if(route==='market'){
        report.renderer=await p.evaluate(()=>{const g=document.getElementById('scene').getContext('webgl2'),e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'unavailable'});
        await snap(p,'market');
      }
      await click(p,'back');assert.equal(await focus(p),'enter');
      let d=await download(p);assert.equal(d.name,name);assert.equal(sha(d.bytes),sha(card(name)));
      await p.locator('#enter').press('Enter');assert.equal(await focus(p),'scene');
      await click(p,'help');assert.equal(await p.locator('#manual').getAttribute('aria-labelledby'),'manualTitle');
      await click(p,route==='pier'?'home':'pier');
      assert.equal(new URL(p.url()).searchParams.get('walk'),route==='pier'?'market':'pier');
      await load(p,'My own walk.png',d.bytes);
      assert((await p.title()).endsWith('Opened postcard'));assert.equal(new URL(p.url()).searchParams.has('walk'),false);
      let copy=await download(p);assert.equal(copy.name,'My own walk.png');assert.equal(sha(copy.bytes),sha(d.bytes));
      assert(!(await state(p,'announce')).includes('original'));
      await p.context().close();ok(route+' original, offline stay, HTTPS byte match, route, identity and focus');
    }
    for(const base of [file,https]){
      const p=await open(base,'?walk=pier',{hasTouch:true});
      const dialogs=[];
      p.on('dialog',d=>{dialogs.push(d.message());return d.dismiss()});
      const cdp=await p.context().newCDPSession(p);
      const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      // Neither mouse nor touch release may undo an Escape pressed during a look.
      for(const touch of [false,true]){
        if(touch)await send('touchStart',[{x:400,y:240,id:1}]);
        else{await p.mouse.move(400,240);await p.mouse.down()}
        await p.keyboard.press('Escape');
        if(touch)await send('touchEnd',[]);
        else await p.mouse.up();
        assert.equal(await focus(p),'enter');
        assert(await p.locator('#hero').isVisible());
        if(touch)await p.touchscreen.tap(400,240);
        else await p.mouse.click(400,240);
        await p.waitForSelector('#back');assert.equal(await focus(p),'scene');
      }
      await p.mouse.move(400,240);await p.mouse.down();await p.mouse.move(440,260);
      await p.keyboard.press('Escape');await p.mouse.up();
      assert.deepEqual(dialogs,[]);assert.equal(await focus(p),'restore');
      // A real new click still asks about the draft. An assistive click works too.
      await p.mouse.click(400,240);assert.equal(dialogs.length,1);
      assert(await p.locator('#restore').isVisible());
      await p.evaluate(()=>document.querySelector('#scene').click());
      assert.equal(dialogs.length,2);await click(p,'restore');assert.equal(await focus(p),'scene');
      await p.context().close();ok((base===file?'file':'HTTPS')+' Escape during a press or drag keeps Picture and the draft');
    }
    for(const base of [file,https]){
      const p=await open(base,'?walk=pier');
      await p.keyboard.down('ArrowRight');await p.waitForFunction(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));await p.keyboard.up('ArrowRight');
      await p.keyboard.down('PageUp');
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      await p.keyboard.up('PageUp');
      await p.keyboard.press('Escape');await p.waitForSelector('#restore');assert.equal(await focus(p),'restore');
      await snap(p,'resume');
      p.once('dialog',d=>d.dismiss());await click(p,'enter');assert(await p.locator('#restore').isVisible());
      await click(p,'restore');assert.equal(await focus(p),'scene');
      // Slow software renderers can take several seconds per frame. Keep turning until
      // the on-screen bearing has actually swept over two seconds of recorded time.
      await p.evaluate(()=>{
        const needle=document.querySelector('#needle');
        const angle=()=>parseFloat(needle.style.transform.slice(7));
        let previous=angle();window.sweep=0;
        const observe=new MutationObserver(()=>{
          const current=angle(),delta=current-previous;
          window.sweep+=Math.atan2(Math.sin(delta),Math.cos(delta));
          previous=current;
          if(window.sweep>=3.8)observe.disconnect();
        });
        observe.observe(needle,{attributes:true,attributeFilter:['style']});
      });
      await p.keyboard.down('ArrowLeft');
      await p.waitForFunction(()=>window.sweep>=3.8,null,{timeout:90000});
      await p.keyboard.up('ArrowLeft');
      const pending=download(p);
      await p.waitForSelector('#work');
      assert(await p.locator('#player').evaluate(e=>e.inert));
      await p.evaluate(()=>{document.getElementById('help').click();document.getElementById('home').click()});
      assert.equal(await p.locator('#manual').isVisible(),false);
      const d=await pending;
      assert.equal(d.name,'Lantern-Quay-walk.png');
      const info=parse(d.bytes);
      assert.equal(info.rows.at(-1)[5],3);assert(new Set(info.rows.map(x=>x[2])).size>=10);assert(info.patches<5);
      await p.waitForSelector('#hero');assert((await p.title()).endsWith('Your walk'));
      assert.equal(await state(p,'current'),'24');assert.equal(await focus(p),'enter');
      if(keep)writeFileSync(join(output,base===file?'live-file.png':'live-https.png'),d.bytes);
      await load(p,'Harbor trip.png',d.bytes);
      assert((await state(p,'announce')).includes('24 frames opened'));
      assert.equal(await state(p,'current'),'24');
      await click(p,'enter');assert.equal(await focus(p),'scene');
      await p.context().close();
      ok((base===file?'file':'https')+' live save, 24 decoded frames, reopen and step inside',{bytes:d.bytes.length,sha256:sha(d.bytes),full:info.full,patches1x1:info.patches});
    }
    {
      const p=await open(file,'?walk=market',{viewport:{width:390,height:844},hasTouch:true,isMobile:true});
      assert(await p.locator('#touchTip').isVisible());assert(await p.locator('#format').isVisible());
      await p.tap('#help');await p.selectOption('#size','480');await snap(p,'compact-choice');await p.tap('#resume');
      const cdp=await p.context().newCDPSession(p);
      const box=await p.locator('#stick').boundingBox();
      const a={x:box.x+box.width/2,y:box.y+box.height*.26,id:1};
      const event=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      const goal=await state(p,'goal');
      await event('touchStart',[a]);await event('touchStart',[a,{x:240,y:245,id:2}]);
      await event('touchMove',[a,{x:294,y:212,id:2}]);
      await p.waitForFunction(start=>document.querySelector('#goal').textContent!==start,goal);
      await event('touchEnd',[]);
      const d=await download(p);assert.equal(d.name,'Lantern-Quay-compact.png');
      assert.equal(d.bytes.readUInt32BE(16),480);assert.equal(d.bytes.readUInt32BE(20),270);
      const parts=parse(d.bytes),last=parts.rows.at(-1);
      const start=parse(card('Lantern-Quay.png')).rows[16];
      assert(last[1]<start[1]&&last[2]>start[2]&&last[3]>start[3],'Expected simultaneous turn and forward movement');
      await load(p,'Compact.png',d.bytes);assert((await state(p,'announce')).includes('24 frames opened'));
      const round=await download(p);assert.equal(sha(round.bytes),sha(d.bytes));
      await p.context().close();ok('portrait multi-touch movement, compact, reopen, identical re-save',{bytes:d.bytes.length});
    }
    {
      const p=await open(file);
      await click(p,'back');await load(p,'local.png',card('Pier-Walk.png'));
      assert((await p.title()).endsWith('Opened postcard'));assert(await p.locator('#fallback').isHidden());
      await p.evaluate(()=>document.getElementById('scene').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
      await p.waitForSelector('#failure');
      assert(await p.locator('#fallback').isHidden());
      assert.equal(await focus(p),'retry');
      await p.context().close();ok('opened card failure never substitutes a market still');
    }
    {
      const p=await open(file);
      await p.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null});
      await p.reload();await p.waitForSelector('#failure');
      assert(await p.locator('#player').isHidden());assert.equal(await focus(p),'retry');
      assert(await p.locator('#open').isDisabled()&&await p.locator('#save').isDisabled()&&await p.locator('#help').isDisabled());
      assert((await state(p,'reason')).includes('WebGL 2'));
      assert.match(await p.locator('#fallback').getAttribute('src'),/market\.jpg$/);
      await Promise.all([p.waitForEvent('load'),click(p,'retry')]);await p.waitForSelector('#failure');
      await p.context().close();ok('no WebGL shows fallback and a single retry action');
    }
    {
      // An ordinary PNG parser could fail after our metadata checks have passed.
      // Recompute the checksum of a test copy so only the image stream is invalid.
      const p=await open(file,'?walk=pier');
      const broken=Buffer.from(card('Lantern-Quay.png'));
      const t=broken.indexOf(Buffer.from('IDAT'));assert(t>8);
      const end=t+4+broken.readUInt32BE(t-4);
      broken[end-1]^=1;
      broken.writeUInt32BE(crc32(broken.subarray(t,end)),end);
      await load(p,'bad-pixels.png',broken);
      assert((await state(p,'announce')).includes('unreadable image frames'));
      assert((await p.title()).endsWith('Pier Walk'));assert(await p.locator('#back').isVisible());
      await click(p,'back');assert.equal(await state(p,'current'),'10');
      await p.context().close();ok('unreadable pixel data rejected without replacing the walk');
    }
    {
      const p=await open(file);
      await p.addInitScript(()=>{Object.defineProperty(window,'DecompressionStream',{value:undefined})});
      await p.reload();await p.waitForSelector('#back');
      await p.evaluate(()=>{window.__notices=[];const el=document.getElementById('announce');new MutationObserver(()=>{if(el.textContent)window.__notices.push(el.textContent)}).observe(el,{childList:true,characterData:true,subtree:true})});
      const original=card('Pier-Walk.png');
      await load(p,'unsupported-inflate.png',original);
      assert((await p.evaluate(()=>window.__notices.join('\n'))).includes('could not check image frames'));
      assert.match(await state(p,'subtitle'),/unverified/);
      const copy=await download(p);
      assert.equal(sha(copy.bytes),sha(original));assert((await p.evaluate(()=>window.__notices.join('\n'))).includes('unverified'));
      await p.waitForFunction(()=>!document.getElementById('announce').textContent);
      for(const [width,height] of [[320,180],[320,480],[800,360],[1024,600]]){
        await p.setViewportSize({width,height});
        const flag=p.locator('#flag');
        assert(await flag.isVisible());assert.match(await flag.textContent(),/unverified/);
        const button=await p.locator('#enter').boundingBox(),box=await flag.boundingBox();
        assert(box.x>=button.x&&box.y>=button.y&&box.x+box.width<=button.x+button.width&&box.y+box.height<=button.y+button.height);
        assert(button.y+button.height<=height&&button.x+button.width<=width);
        assert((await p.locator('#frame').boundingBox()).width>=100);
      }
      await click(p,'help');await click(p,'pier');await click(p,'back');
      assert(await p.locator('#flag').isHidden());
      await p.context().close();ok('missing decoder warning persists at short heights and clears on a new walk');
    }
    {
      const p=await open(file,'?walk=market',{hasTouch:true,isMobile:true,viewport:{width:320,height:480}});
      const tip=p.locator('#announce');
      assert(await tip.isVisible());assert.match(await tip.textContent(),/turquoise/);
      const box=await tip.boundingBox(),stick=await p.locator('#stick').boundingBox(),sprint=await p.locator('#run').boundingBox();
      assert(box.x>stick.x+stick.width&&box.x+box.width<sprint.x);
      await p.context().close();ok('short-screen guidance keeps both touch controls clear');
    }
    {
      const p=await open(file,'?walk=pier');
      const warn=()=>p.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
      assert.equal(await warn(),false);
      await p.keyboard.down('PageDown');await p.waitForFunction(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));await p.keyboard.up('PageDown');
      assert.equal(await warn(),true);
      const keepWalk=async()=>{
        await click(p,'help');p.once('dialog',d=>d.dismiss());await click(p,'home');
        assert(await p.locator('#manual').isHidden());assert.equal(await focus(p),'help');
        assert.match(await p.getByRole('status').filter({hasText:'walk was kept'}).innerText(),/walk was kept/);
        assert((await p.title()).endsWith('Pier Walk'));assert.equal(await warn(),true);
      };
      await keepWalk();
      await p.keyboard.press('Escape');assert.equal(await focus(p),'restore');assert.equal(await warn(),true);
      await keepWalk();assert(await p.locator('#restore').isVisible());
      p.once('dialog',d=>d.dismiss());
      await load(p,'discard.png',card('Lantern-Quay.png'));
      assert(await p.locator('#restore').isVisible());assert((await p.title()).endsWith('Pier Walk'));
      await click(p,'restore');
      await click(p,'help');p.once('dialog',d=>d.accept());await click(p,'home');
      assert((await p.title()).endsWith('Market Lane'));assert.equal(await warn(),false);
      await p.context().close();ok('cancel reveals the kept walk in both modes, accepting a switch clears the unload warning');
    }
    {
      const p=await open(file,'?walk=market');
      await click(p,'back');
      const slider=p.locator('#frame');
      await slider.press('PageDown');assert(+await slider.inputValue()<17);
      assert(await p.locator('#hero').isVisible());assert.equal(await focus(p),'frame');
      await slider.press('PageUp');assert.equal(await slider.inputValue(),'17');
      await p.evaluate(()=>{
        const read=File.prototype.arrayBuffer;
        File.prototype.arrayBuffer=async function(){
          await new Promise(resume=>window.resumeRead=resume);
          return read.call(this);
        };
      });
      await p.setInputFiles('#input',join(home,'cards','Pier-Walk.png'));
      await p.waitForSelector('#work');
      await p.setViewportSize({width:480,height:760});
      await p.waitForFunction(()=>typeof window.resumeRead==='function'&&innerWidth===480);
      await p.evaluate(()=>window.resumeRead());
      await p.waitForSelector('#work',{state:'hidden'});
      await p.waitForFunction(()=>{
        const c=document.querySelector('#scene');
        return Math.abs(c.width/c.height-innerWidth/innerHeight)<.004;
      });
      assert.equal(await focus(p),'enter');
      assert.equal(await state(p,'current'),'24');
      await p.context().close();ok('keyboard scrubbing and resize during file read');
    }
    {
      const p=await open(file,'?walk=market',{hasTouch:true,isMobile:true,viewport:{width:320,height:480}});
      const cdp=await p.context().newCDPSession(p);
      const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      const at=async(id,n)=>{
        const {x,y,width,height}=await p.locator('#'+id).boundingBox();
        return {x:x+width/2,y:y+height/2,id:n};
      };
      const stick=await at('stick',1),sprint=await at('run',2);
      await p.evaluate(()=>{
        window.taps=[];
        for(const id of ['run','save','help','back']){
          document.getElementById(id).addEventListener('click',()=>window.taps.push(id),true);
        }
      });
      for(const id of ['run','save','help','back']){
        const key=await at(id,2),away={id:2,x:160,y:200};
        await send('touchStart',[stick]);await send('touchStart',[stick,key]);
        await send('touchMove',[stick,away]);await send('touchEnd',[away]);await send('touchEnd',[]);
        assert.deepEqual(await p.evaluate(()=>window.taps),[],'Dragging off '+id+' must cancel the tap');
      }
      await send('touchStart',[stick]);
      await send('touchMove',[{...stick,x:stick.x+3}]);
      await send('touchStart',[stick,sprint]);await send('touchEnd',[sprint]);
      await p.waitForFunction(()=>document.getElementById('run').getAttribute('aria-pressed')==='true');
      await p.waitForFunction(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
      await send('touchEnd',[]);assert.deepEqual(await p.evaluate(()=>window.taps),['run']);
      await p.tap('#back');await p.waitForSelector('#restore');
      for(const [width,height] of [[320,480],[360,400],[390,540],[480,320],[568,320],[320,180]]){
        await p.setViewportSize({width,height});
        assert(await p.evaluate(()=>{
          const items=['restore','enter','play','frame','save','open','help'].map(id=>document.getElementById(id));
          return items.every(el=>{
            const r=el.getBoundingClientRect();
            return r.x>=0&&r.y>=0&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5&&el.scrollWidth<=el.clientWidth+1
              &&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          });
        }),'Clipped control at '+width+'x'+height);
        if(width===320&&height===480)await snap(p,'small-screen');
      }
      await p.context().close();ok('second-finger sprint and six compact resume layouts');
    }
    {
      const p=await open(file);
      await p.evaluate(()=>{
        const read=CanvasRenderingContext2D.prototype.getImageData;
        CanvasRenderingContext2D.prototype.getImageData=function(...args){
          const result=read.call(this,...args);result.data[3]=0;return result;
        };
      });
      let downloads=0;p.on('download',()=>downloads++);
      await p.evaluate(()=>document.querySelector('#save').onclick());
      assert.match(await state(p,'announce'),/canvas pixels/);
      assert.equal(downloads,0);assert(await p.locator('#back').isVisible());
      assert(!await p.locator('#player').evaluate(e=>e.inert));
      await p.context().close();ok('blocked canvas readback keeps the walk without a bad download');
    }
    {
      // The real player and WebGL run at an explicit cadence. No game state is injected.
      const p=await open(file,'?walk=market',{viewport:{width:640,height:360}});
      await p.addInitScript(()=>{
        let raf,now=0;
        Object.defineProperty(performance,'now',{value:()=>now});
        window.requestAnimationFrame=fn=>{raf=fn;return 1};
        window.advanceBy=ms=>{while(ms>0){const step=Math.min(ms,250);ms-=step;raf(now+=step)}};
      });
      await p.reload();
      const walk=async(key,ms)=>{
        await p.keyboard.down(key);await p.evaluate(ms=>window.advanceBy(ms),ms);await p.keyboard.up(key);
      };
      assert.equal(await state(p,'count'),'0 / 3 lit');
      await walk('w',4150);assert.equal(await state(p,'count'),'1 / 3 lit');
      await walk('d',1550);assert.equal(await state(p,'count'),'2 / 3 lit');
      await walk('a',1460);await p.keyboard.down('Shift');await walk('w',2830);await p.keyboard.up('Shift');
      assert.equal(await state(p,'count'),'3 / 3 lit');assert.match(await state(p,'goal'),/released/);
      await snap(p,'lanterns');
      const [d]=await Promise.all([p.waitForEvent('download',{timeout:120000}),p.evaluate(()=>document.querySelector('#save').click())]);
      const bytes=readFileSync(await d.path()),info=parse(bytes);
      assert.equal(info.rows.at(-1)[5],7);assert.equal(info.rows[0][5],3);
      await p.context().close();
      const q=await open(file);
      await load(q,'All three.png',bytes);await click(q,'enter');
      assert.equal(await state(q,'count'),'3 / 3 lit');
      await q.context().close();ok('three-lantern walk, animated export and completion in a fresh tab',{colors:info.colors});
    }
    {
      const p=await open(file,'?walk=pier');
      assert.equal(await p.locator('#announce[role=status][aria-atomic=true]').count(),1);
      assert.equal(await p.locator('#player #announce').count(),0);
      await click(p,'help');await click(p,'close');assert(await p.locator('#manual').isHidden());
      await click(p,'run');assert.equal(await p.locator('#run').getAttribute('aria-pressed'),'true');
      await click(p,'run');assert.equal(await p.locator('#run').getAttribute('aria-pressed'),'false');
      await click(p,'back');
      for(const id of ['restore','open','save','play','enter']){
        if(await p.locator('#'+id).isHidden())continue;
        await p.focus('#'+id);
        for(const k of ['PageDown','ArrowRight','w'])await p.keyboard.press(k);
        assert(await p.locator('#hero').isVisible());
      }
      const start=await state(p,'current');
      await click(p,'play');
      await p.waitForFunction(old=>document.querySelector('#current').textContent!==old,start);
      await p.waitForFunction(()=>document.getElementById('current').textContent==='24');
      assert.equal(await p.locator('#play').getAttribute('aria-label'),'Play postcard');
      const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click(p,'open')]);
      await chooser.setFiles(join(home,'cards','Lantern-Quay.png'));
      await p.waitForFunction(()=>document.title.endsWith('Opened postcard'));
      const input=await download(p);assert.equal(sha(input.bytes),sha(card('Lantern-Quay.png')));
      const dt=await p.evaluateHandle(()=>new DataTransfer());
      // Drop the other card and confirm the original bytes survive.
      await p.evaluate(async({data,buf})=>{
        data.items.add(new File([Uint8Array.from(atob(buf),s=>s.charCodeAt(0))],'Dropped.png',{type:'image/png'}));
      },{data:dt,buf:card('Pier-Walk.png').toString('base64')});
      await p.dispatchEvent('body','dragover',{dataTransfer:dt});
      assert(await p.locator('body.drop').count());
      await p.dispatchEvent('body','drop',{dataTransfer:dt});
      await p.waitForSelector('#work',{state:'hidden'});
      const dropped=await download(p);assert.equal(dropped.name,'Dropped.png');assert.equal(sha(dropped.bytes),sha(card('Pier-Walk.png')));
      assert.equal(await p.locator('body.drop').count(),0);await dt.dispose();
      await p.context().close();ok('help controls, sprint, picture keys, playback, file chooser and drag-and-drop');
    }
    {
      const p=await open(file,'?walk=pier');
      const unsaved=()=>p.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
      await p.evaluate(()=>document.getElementById('stick').click());
      await p.waitForFunction(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
      await click(p,'back');assert(await p.locator('#restore').isVisible());
      await p.evaluate(()=>{
        const g=document.querySelector('#scene').getContext('webgl2');
        window.lost=g.getExtension('WEBGL_lose_context');window.lost.loseContext();
      });
      await p.waitForSelector('#failure');
      assert(await unsaved());assert.match(await p.locator('#fallback').getAttribute('src'),/pier\.jpg$/);
      p.once('dialog',d=>d.dismiss());await click(p,'retry');assert(await p.locator('#failure').isVisible());
      await p.evaluate(()=>window.lost.restoreContext());
      await p.waitForSelector('#restore');assert.equal(await focus(p),'restore');assert(await unsaved());
      await click(p,'restore');assert.equal(await focus(p),'scene');assert(await unsaved());
      await p.context().close();ok('single-step activation, graphics restoration and in-memory draft recovery');
    }
    for(const frame of [1,8,24]){
      const p=await open(file);let downloads=0;
      p.on('download',()=>downloads++);
      await p.evaluate(async n=>{
        const el=id=>document.getElementById(id),g=el('scene').getContext('webgl2');
        const ext=window.lose=g.getExtension('WEBGL_lose_context');if(!ext)throw Error('No context loss extension');
        const obs=new MutationObserver(()=>{
          if(+el('progress').value===n){obs.disconnect();ext.loseContext()}
        });
        obs.observe(el('progress'),{attributes:true});await el('save').onclick();
      },frame);
      await p.waitForSelector('#failure');await p.waitForTimeout(220);
      assert.equal(await focus(p),'retry');assert.equal(downloads,0);
      assert.equal(await state(p,'announce'),'');
      const n=await p.locator('#progress').evaluate(e=>e.value);assert.equal(n,frame);
      await p.evaluate(()=>{
        for(const id of ['back','help','pier','open'])document.getElementById(id).click();
        document.dispatchEvent(new DragEvent('dragover',{cancelable:true}));
      });
      assert(await p.locator('#player').isHidden());assert(!(await p.locator('body').evaluate(e=>e.classList.contains('drop'))));
      assert((await p.title()).endsWith('Market Lane'));assert.equal(await focus(p),'retry');
      if(frame===8){
        await snap(p,'interrupted');
        await p.evaluate(()=>window.lose.restoreContext());
        await p.waitForSelector('#back');
        assert.equal(await focus(p),'scene');assert.equal(downloads,0);
        await click(p,'back');assert.equal(await state(p,'current'),'17');
      }
      await p.context().close();ok('WebGL loss at '+frame+' stops export',{downloads});
    }
    {
      const p=await open(file);
      await p.evaluate(()=>{document.getElementById('help').click();document.getElementById('scene').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()});
      await p.waitForSelector('#failure');assert(await p.locator('#manual').isHidden());assert.equal(await focus(p),'retry');
      await p.context().close();ok('context loss closes the active help dialog');
    }
    {
      const p=await open(file,'',{javaScriptEnabled:false});
      assert(await p.locator('noscript p').isVisible());assert(await p.locator('header').isHidden());
      await p.context().close();ok('JavaScript disabled shows instructions alone');
    }
    assert.deepEqual(report.errors,[]);
    report.pass=true;
  }finally{
    if(b)await b.close();
    if(server.listening)await new Promise(done=>server.close(done));
  }
}
try{await run()}finally{
  if(keep)writeFileSync(join(output,'browser.json'),JSON.stringify(report,null,2)+'\n');
  rmSync(scratch,{recursive:true,force:true});
}
