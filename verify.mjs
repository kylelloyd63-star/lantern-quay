// Offline regression checks. The page logic, animation data and encoder are real.
// Rendering, the DOM, the clock and the browser's file delivery are simulated.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {crc32,inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';

const read=path=>readFileSync(new URL(path,import.meta.url));
const html=read('docs/index.html').toString(),readme=read('README.md').toString();
const script=html.split('<script>')[1].split('</script>')[0];
const starts=html.match(/id="starts">([^<]+)<\/script>/)[1];
const root='https://kylelloyd63-star.github.io/lantern-quay/';
const routes=[
  ['market',17,'Lantern-Quay.png','7c7fa19dfcea5f0d94efca3c4e5b34d6e11aad564bb09b7c5eb8db60e7e5309b'],
  ['pier',10,'Pier-Walk.png','4d1f59629cab63cde48ead7ca385d2a4d4c2c064aff900284c1819f31923a771']
];
assert(Buffer.byteLength(html)<90000);
const tags=html.match(/<meta property="og:[^>]+>/g);
assert(tags.some(t=>t.includes('property="og:url" content="'+root+'"')));
assert(tags.some(t=>t.includes('property="og:image" content="'+root+'previews/market.jpg"')));
assert(!/base64,|\bfetch\(|https?:\/\//i.test(html.replace(/<meta property="og:[^>]+>/g,'')));
new vm.Script(script);
const digest=s=>'sha256-'+createHash('sha256').update(s).digest('base64');
assert(html.includes("script-src '"+digest(script)+"'"));
assert(html.includes("style-src '"+digest(html.split('<style>')[1].split('</style>')[0])+"'"));
assert(!html.includes('unsafe-inline')&&!html.includes(' style='));
const policy=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
{
 const rules=policy.split('; ').map(value=>value.split(' '));
 assert.equal(new Set(rules.map(([name])=>name)).size,rules.length);
 assert.deepEqual(Object.fromEntries(rules.map(([name,...v])=>[name,v])),{
   'default-src':["'none'"],'img-src':["'self'",'data:','blob:'],
   'style-src':["'"+digest(html.split('<style>')[1].split('</style>')[0])+"'"],
   'script-src':["'"+digest(script)+"'"],'connect-src':["'none'"],
   'base-uri':["'none'"],'form-action':["'none'"],'object-src':["'none'"]
 });
}
assert.equal(html.split('render=createHarbor(canvas);').length,2,'Expected one real renderer call');
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));

function checkImage(bytes){
  let pos=8,n=0,w,h;
  while(pos<bytes.length){
    const end=pos+8+bytes.readUInt32BE(pos);
    const type=bytes.toString('ascii',pos+4,pos+8);
    assert.equal(crc32(bytes.subarray(pos+4,end)),bytes.readUInt32BE(end));
    if(type==='fcTL'){w=bytes.readUInt32BE(pos+12);h=bytes.readUInt32BE(pos+16)}
    if(type==='IDAT'||type==='fdAT'){
      const size=h*(4*w+1);
      const data=inflateSync(bytes.subarray(pos+(type==='IDAT'?8:12),end),{maxOutputLength:size});
      assert.equal(data.length,size);n++;
    }
    pos=end+4;
  }
  assert.equal(pos,bytes.length);assert.equal(n,24);
}

function launch(search,width=1440,protocol='https:'){
  const ids={},keys={},files=[],paints=[];
  let next,blob,confirm=true,unload;
  const triggers={};
  function element(tag='div'){
    return {tagName:tag.toUpperCase(),style:{},classList:{add(){},remove(){}},
      setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},
      setPointerCapture(){},getBoundingClientRect(){return {left:0,top:0,width:100,height:100}},
      focus(){document.activeElement=this},addEventListener(){},removeEventListener(){},appendChild(){},remove(){},
      confirm(){return confirm},
      showModal(){this.open=true},close(){this.open=false},
      click(){assert.equal(tag,'a','Unexpected click or file picker');files.push([this.href,this.download])},
      getContext(){return {drawImage(){},getImageData(){return {data:new Uint8ClampedArray(640*360*4).fill(255)}}}}
    };
  }
  for(const [,tag,id,attrs] of html.matchAll(/<(\w+)\b[^<>]*?\bid="([^"]+)"([^<>]*)>/g)){
    ids[id]=Object.assign(element(tag),{hidden:/\bhidden\b/.test(attrs)});
  }
  ids.starts.textContent=starts;
  const document={body:element('body'),createElement:element,getElementById:id=>ids[id],
    addEventListener:(name,fn)=>{keys[name]=fn}};
  const window=element();
  window.addEventListener=(event,fn)=>{triggers[event]=fn;if(event==='beforeunload')unload=fn};
  window.removeEventListener=(event,fn)=>{if(event==='beforeunload'&&unload===fn)unload=null};
  const ctx={document,window,location:{search,protocol},URLSearchParams,
    requestAnimationFrame:fn=>next=fn,performance:{now:()=>0},
    devicePixelRatio:1,innerWidth:width,innerHeight:width>440?900:740,
    setTimeout:(fn,ms)=>ms<10?setImmediate(fn):null,clearTimeout(){},
    Blob,TextEncoder,Uint8Array,Uint8ClampedArray,CompressionStream,DecompressionStream,Response,
    URL:{createObjectURL(b){blob=b;return 'blob:test'},revokeObjectURL(){}},
    paint:v=>paints.push([...v])};
  const stub=script.replace('render=createHarbor(canvas);','render=paint;');
  assert.notEqual(stub,script,'Renderer stub did not replace the expected call');
  assert(stub.lastIndexOf('})();')>0);
  vm.runInNewContext(stub.slice(0,stub.lastIndexOf('})();'))+
    'globalThis.api={readCard,openFile,advance,step,recording,canStand,live:()=>live,active:()=>active.slice(),ready:()=>!busy,loss:()=>fail("Interrupted"),quality:()=>quality,checkPixels,read:Postcard.read};})();',ctx);
  assert(ids.failure.hidden,ids.reason.textContent);
  assert(ctx.api.live()&&!ids.walk.hidden&&ids.hero.hidden);
  assert.equal(files.length,0);assert.equal(paints.length,1);assert.equal(typeof next,'function');
  return {ids,keys,files,paints,document,triggers,window,blob:()=>blob,answer:x=>confirm=x,
   frame:t=>next(t),protected:()=>!!unload,...ctx.api};
}

for(const [key,frame,file,sha] of routes){
  const path='docs/previews/'+key+'.jpg',target=root+'?walk='+key;
  assert(readme.includes(']('+path+')]('+target+')'));
  const thumb=read(path);
  assert(thumb.length<100000&&thumb.readUInt16BE(0)===0xffd8);
  const png=read('docs/cards/'+file);
  assert.equal(createHash('sha256').update(png).digest('hex'),sha);
  checkImage(png);
  const pc=launch(new URL(target).search),rows=pc.readCard(png),entry=rows[frame-1];
  assert.equal(rows.length,24);same(rows,JSON.parse(starts)[key]);
  assert(rows.every(row=>pc.canStand(row[0],row[1])));
  assert.equal(entry[5],key==='market'?0:3);
  same(pc.paints[0],entry);
  assert.equal(Number(pc.ids.current.textContent),frame);
  pc.keys.keydown({code:'KeyW',preventDefault(){}});
  for(let i=0;i<(key==='market'?26:6);i++)pc.advance(1/12);
  pc.keys.keyup({code:'KeyW'});
  assert(pc.active()[1]<entry[1]);assert.equal(pc.active()[5],key==='market'?1:7);
  const branch=pc.active();assert(pc.protected());
  pc.ids.back.onclick();assert(!pc.live());same(pc.active(),entry);
  assert(!pc.ids.restore.hidden);assert.equal(pc.document.activeElement,pc.ids.restore);
  pc.answer(false);pc.ids.enter.onclick();assert(!pc.live());assert(pc.protected());
  pc.ids.frame.oninput({target:{value:'3'}});pc.ids.restore.onclick();same(pc.active(),branch);
  assert.equal(pc.document.activeElement,pc.ids.scene);
  pc.ids.back.onclick();pc.answer(true);assert.equal(Number(pc.ids.current.textContent),frame);
  const local=launch('?walk='+key,900,'file:');
  local.ids.back.onclick();await local.ids.save.onclick();
  assert.equal(local.files.length,0);assert(local.ids.announce.textContent.includes('docs/cards/'+file));
  await pc.ids.save.onclick();same(pc.files,[['cards/'+file,file]]);
  pc.ids.frame.oninput({target:{value:'24'}});pc.ids.enter.onclick();same(pc.active(),rows[23]);
  pc.ids.help.onclick();pc.ids[key==='market'?'pier':'home'].onclick();
  assert(pc.live());same(pc.active(),JSON.parse(starts)[key==='market'?'pier':'market'][key==='market'?9:16]);

  const phone=launch('?walk='+key,360),{scene,stick}=phone.ids;
  same(phone.paints[0],entry);
  stick.onpointerdown({pointerId:1,clientX:50,clientY:12});
  scene.onpointerdown({button:0,pointerId:2,clientX:170,clientY:320});
  scene.onpointermove({pointerId:2,clientX:200,clientY:300});
  for(let i=0;i<26;i++)phone.advance(1/12);
  stick.onpointerup({pointerId:1});scene.onpointerup({pointerId:2});
  const moved=phone.active(),walk=phone.recording();
  assert(moved[1]<entry[1]&&moved[2]>entry[2]&&moved[3]>entry[3]);
  same(walk.at(-1),moved);
  await phone.ids.save.onclick();
  same(phone.files,[['blob:test','Lantern-Quay-walk.png']]);
  assert(!phone.live());same(phone.active(),moved);
  const saved=phone.blob(),out=Buffer.from(await saved.arrayBuffer());
  checkImage(out);same(phone.readCard(out),walk);
  assert(!phone.protected());
  const incoming=Object.assign(new Blob([png]),{name:'My trip.png'});
  await phone.openFile(incoming);same(phone.active(),rows[23]);
  assert.equal(phone.document.title,'Lantern Quay · Opened postcard');
  await phone.ids.save.onclick();
  assert.equal(phone.files.at(-1)[1],incoming.name);
  assert(Buffer.from(await phone.blob().arrayBuffer()).equals(png));
  await phone.openFile(saved);same(phone.active(),moved);
  const patches=[];phone.read(out,patches);assert.equal(patches.length,24);
  assert(await phone.checkPixels(patches));
  await assert.rejects(phone.checkPixels([[patches[0][0],1,1]]),/unreadable image frames/);
  await assert.rejects(phone.checkPixels([[patches[0][0],2561,361]]),/unreadable image frames/);
  phone.ids.enter.onclick();assert(phone.live());
  const damaged=Buffer.from(png);damaged[230]^=1;
  assert.throws(()=>phone.readCard(damaged));assert.throws(()=>phone.readCard(png.subarray(0,-1)));
  await phone.openFile(new Blob([damaged]));same(phone.active(),moved);assert(phone.live());
  assert(phone.ids.announce.textContent.includes('original'));
  console.log('PASS',key,frame,'— direct entry, keyboard, touch, original download, fork, restoration and damage rejection');
}
const initial=JSON.parse(starts).market[16];
for(const search of ['','?walk=unknown','?walk=__proto__'])same(launch(search).paints[0],initial);
const {step,canStand}=launch('');
let v=initial;
for(let i=0;i<226;i++)v=step(v,1/12,0,1,0,i>=26);
assert(v[5]===5&&v[1]>-15.75&&v[1]<-15);
for(let i=0;i<4;i++)v=step(v,1/12,1,0,0,false);
for(let i=0;i<24;i++)v=step(v,1/12,0,1,0,true);
assert(canStand(v[0],v[1])&&v[1]>-17.18&&v[1]<-17.09);
console.log('PASS default and unknown routes, collision and pier boundary');

// Advance the actual animation callback under an explicit clock, not platform timers.
const key=(pc,code,down=true,target=pc.ids.scene)=>pc.keys[down?'keydown':'keyup']({code,target,preventDefault(){}});
for(const fps of [2,3,5,10,12,15,24,30,60,90,120]){
  const pc=launch(''),start=pc.active();
  key(pc,'KeyW');
  for(let i=1;i<=fps*3;++i)pc.frame(i*1000/fps);
  const walk=pc.recording();
  assert.equal(walk.length,24);
  assert.equal(new Set(walk.map(r=>r[4])).size,24,'Recorded duplicate time at '+fps+' fps');
  assert(Math.abs(pc.active()[4]-start[4]-3)<1e-7);
  assert(Math.abs(walk.at(-1)[4]-walk[0][4]-23/12)<1e-7);
  assert(Math.abs(Math.hypot(start[0]-pc.active()[0],start[1]-pc.active()[1])-3*2.84)<.001);
  key(pc,'KeyW',false);
  assert(pc.protected());
}
const quality=launch('');
for(let i=1;i<=34;i++)quality.frame(i*100);
assert.equal(quality.quality(),.55);
for(let i=1;i<=395;i++)quality.frame(3400+i*1000/30);
assert.equal(quality.quality(),1);
assert(!quality.protected());
const pause=quality.active()[4];
const wobble=launch(''),pad=wobble.ids.stick;
pad.onpointerdown({pointerId:8,clientX:50,clientY:50});
pad.onpointermove({pointerId:8,clientX:53,clientY:52});
for(let i=0;i<12;i++)wobble.advance(1/12);
assert(initial[1]-wobble.active()[1]>2.2,'Slight jitter stopped a centered hold');
pad.onpointerup({pointerId:8});
const still=wobble.active();wobble.advance(1/12);same(still.slice(0,4),wobble.active().slice(0,4));
quality.frame(998000);
assert(Math.abs(quality.active()[4]-pause-.5)<.00001);
const keys=launch('');
const old=keys.active();key(keys,'PageUp');keys.advance(.06);key(keys,'PageUp',false);
assert(keys.active()[3]>old[3]);assert(keys.protected());
key(keys,'PageDown');keys.advance(.06);key(keys,'PageDown',false);
assert(Math.abs(keys.active()[3]-old[3])<1e-7);
key(keys,'Space',true,keys.ids.stick);keys.advance(.06);key(keys,'Space',false);
assert(keys.active()[1]<old[1]);
const stayed=keys.active();
keys.answer(false);
await keys.openFile(new Blob([read('docs/cards/Pier-Walk.png')]));
same(keys.active(),stayed);assert(keys.live());
keys.ids.help.onclick();keys.ids.pier.onclick();
assert(!keys.ids.manual.open);same(keys.active(),stayed);
assert(keys.protected());assert.match(keys.ids.announce.textContent,/walk was kept/);
keys.answer(true);keys.ids.help.onclick();keys.ids.pier.onclick();assert(!keys.protected());assert(!keys.ids.manual.open);
const saved=launch('');
const writing=saved.ids.save.onclick();
assert(!saved.ready()&&saved.ids.player.inert);
saved.ids.help.onclick();saved.ids.pier.onclick();saved.ids.back.onclick();
assert(!saved.ids.manual.open&&saved.live());assert(saved.document.title.endsWith('Market Lane'));
saved.loss();await writing;
assert(!saved.live()&&saved.ids.walk.hidden&&saved.ids.hero.hidden&&saved.ids.player.inert);
assert.equal(saved.document.activeElement,saved.ids.retry);
assert(!saved.files.length&&!saved.ids.announce.textContent);
const pending=launch('');
let resolvePending;
const waiting=pending.openFile({size:4,arrayBuffer:()=>new Promise(resolve=>{resolvePending=resolve})});
pending.loss();resolvePending(new Uint8Array());await waiting;
assert(pending.ids.hero.hidden&&!pending.ids.failure.hidden&&!pending.ids.announce.textContent);
console.log('PASS 11 frame rates, recording length, adaptive recovery, long pause, keyboard pitch, resume and interruption handling');
