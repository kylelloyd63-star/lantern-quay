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
assert(!/base64,|\bfetch\(|https?:\/\//i.test(html));
new vm.Script(script);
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

function launch(search,width=1440){
  const ids={},keys={},files=[],paints=[];
  let next,blob;
  function element(tag='div'){
    return {tagName:tag.toUpperCase(),style:{},classList:{add(){},remove(){}},
      setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},
      setPointerCapture(){},getBoundingClientRect(){return {left:0,top:0,width:100,height:100}},
      addEventListener(){},appendChild(){},remove(){},
      showModal(){this.open=true},close(){this.open=false},
      click(){assert.equal(tag,'a','Unexpected click or file picker');files.push([this.href,this.download])},
      getContext(){return {drawImage(){},getImageData(){return {data:new Uint8ClampedArray(640*360*4)}}}}
    };
  }
  for(const [,tag,id,attrs] of html.matchAll(/<(\w+)\b[^<>]*?\bid="([^"]+)"([^<>]*)>/g)){
    ids[id]=Object.assign(element(tag),{hidden:/\bhidden\b/.test(attrs)});
  }
  ids.starts.textContent=starts;
  const document={body:element('body'),createElement:element,getElementById:id=>ids[id],
    addEventListener:(name,fn)=>{keys[name]=fn}};
  const ctx={document,window:element(),location:{search},URLSearchParams,
    requestAnimationFrame:fn=>next=fn,performance:{now:()=>0},
    devicePixelRatio:1,innerWidth:width,innerHeight:width>440?900:740,
    setTimeout:(fn,ms)=>ms<10?setImmediate(fn):null,clearTimeout(){},
    Blob,TextEncoder,Uint8Array,Uint8ClampedArray,CompressionStream,Response,
    URL:{createObjectURL(b){blob=b;return 'blob:test'},revokeObjectURL(){}},
    paint:v=>paints.push([...v])};
  const stub=script.replace('render=createHarbor(canvas);','render=paint;');
  vm.runInNewContext(stub.slice(0,stub.lastIndexOf('})();'))+
    'globalThis.api={readCard,openFile,advance,step,recording,canStand,live:()=>live,active:()=>active.slice()};})();',ctx);
  assert(ids.failure.hidden,ids.reason.textContent);
  assert(ctx.api.live()&&!ids.walk.hidden&&ids.hero.hidden);
  assert.equal(files.length,0);assert.equal(paints.length,1);assert.equal(typeof next,'function');
  return {ids,keys,files,paints,blob:()=>blob,...ctx.api};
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
  pc.ids.back.onclick();assert(!pc.live());same(pc.active(),entry);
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
  await phone.openFile(new Blob([png]));same(phone.active(),rows[23]);
  await phone.openFile(saved);same(phone.active(),moved);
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
