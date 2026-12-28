// node fuzz.js <dir> <n>: 随机牌组 × 随机行头 × 随机场次，乱打，查不变式
const dir=require('path').resolve(process.argv[2]),N=+process.argv[3]||2000;
for(const f of ['data.js','stages.js','engine.js'])require(dir+'/'+f);
const CM=globalThis.CM,ids=Object.keys(CM.CARDS),rel=Object.keys(CM.RELICS),en=Object.keys(CM.ENEMIES);
const bad={};const fail=(m,x)=>{(bad[m]=bad[m]||{n:0,x}).n++;};
let plays=0,maxTurn=0,maxHit=0,cmp=0,where='';const seen={};
const num=o=>{for(const k in o){const v=o[k];if(typeof v==='number'&&(!isFinite(v)||v!==Math.floor(v)))return k+'='+v;}return '';};
function check(c,tag){
  const all=c.hand.concat(c.drawPile,c.exh),u=new Set(all.map(k=>k.uid));
  if(u.size!==all.length)fail('牌重复 '+tag);
  if(all.some(k=>!k||!k.id))fail('空牌 '+tag);
  if(c.hand.length>10)fail('手牌超10 '+tag);
  if(!isFinite(c.energy)||c.energy<0)fail('火 '+c.energy+' '+tag);
  for(const w of [c.player].concat(c.enemies)){const b=num({hp:w.hp,block:w.block,maxHp:w.maxHp})||num(w.st);if(b)fail('坏数 '+b+' '+tag);
    if(w.hp<0||w.block<0||w.hp>w.maxHp)fail('越界 '+tag);for(const k in w.st)if(w.st[k]<0)fail('负状态 '+k+' '+tag);
    if(w.st.thread>10)fail('牵丝超限 '+tag);for(const k in w.st)if(w.st[k]&&!CM.STATUS[k]&&k!=='thornsOff')fail('没说明的状态 '+k);}
  if(!c.over&&!c.alive().length)fail('没人了却没赢 '+tag);
  if(!c.over&&c.player.hp<=0)fail('0 血没输 '+tag);
}
for(let i=0;i<N;i++){
  const R=new CM.Rng(i*7919+3);
  const run=CM.newRun({seed:'F'+i,asc:R.int(11)});run.act=R.int(5);run.len=run.len||5;
  run.maxHp=80+R.int(200);run.hp=1+R.int(run.maxHp);
  if(R.next()<.8)run.deck=run.deck.map(k=>R.next()<.75?{id:R.pick(ids),up:R.int(2)}:k).map(k=>CM.CARDS[k.id].u?k:{id:k.id,up:0});
  run.relics=R.shuffle(rel.slice()).slice(0,R.int(9));
  run.node={type:R.pick(['fight','elite','boss']),r:0,c:0};
  const keys=[];for(let j=0,n=1+R.int(3);j<n;j++)keys.push(R.pick(en));
  where=i+' '+keys;
  let c;try{c=CM.newCombat(run,keys,new CM.Rng(i));c.start();check(c,'开场');
  let t=0;while(!c.over&&t<40){let p=0;
    while(!c.over){const ok=[];c.hand.forEach((k,x)=>{const d=CM.CARDS[k.id];if(d.t)c.alive().forEach(e=>{if(c.canPlay(k,e))ok.push([x,e]);});else if(c.canPlay(k,null))ok.push([x,null]);});
      if(!ok.length||(p>3&&R.next()<.02))break;
      const [x,e]=R.pick(ok),k=c.hand[x],al=c.alive(),only=al.length===1?al[0]:null,lv=c.liveVals(k,e);
      const b=num(lv.v);if(b)fail('牌面坏数 '+k.id+' '+b);
      let pre=null;if(only&&lv.now&&!c.player.st.double&&!c.player.st.cinder&&k.id!=='starfall')pre={h:only.hp+only.block,rev:only.rev,total:lv.now.total,id:k.id};
      const cl=CM.cloneCombat(c);const ex=only?0:c.enemies.indexOf(e);
      if(!c.play(x,e))fail('能打却打不出 '+k.id);p++;plays++;seen[k.id+k.up]=1;
      cl.play(x,e?cl.enemies[c.enemies.indexOf(e)]:null);
      const S=z=>JSON.stringify([z.player,z.enemies.map(q=>[q.hp,q.block,q.st]),z.hand,z.drawPile,z.exh,z.energy,z.over]);
      if(S(c)!==S(cl))fail('复制的战斗打出来不一样 '+k.id);
      if(pre&&only.rev===pre.rev&&!only.dead&&!c.over){cmp++;const got=pre.h-only.hp-only.block;const burn=c.fx.some(f=>f.t==='burn');if(got!==pre.total&&!burn)fail('牌面总伤不对 '+pre.id,[pre.total,got,where]);if(got>maxHit)maxHit=got;}
      c.fx.length=0;check(c,'打 '+k.id);if(p>150){fail('一回合打不完',where);break;}}
    if(c.over)break;c.endTurn();check(c,'收尾');
    for(const e of c.enemies.slice()){if(c.over)break;const it=e.dead?null:c.intent(e);if(it&&it.dmg!==undefined&&!isFinite(it.dmg))fail('意图坏数 '+e.key);c.enemyStep(e);check(c,'敌 '+e.key);}
    if(!c.over){c.startTurn();check(c,'开回合');}t++;c.fx.length=0;}
  maxTurn=Math.max(maxTurn,t);if(!c.over)fail('40 回合没完',where);
  if(c.over)CM.finishCombat(run,c);
  }catch(err){fail('抛错 '+err.message,where+' '+(err.stack||'').split('\n')[1]);}
}
console.log({N,plays,cmp,maxTurn,maxHit,没打过:ids.flatMap(k=>[k+0,CM.CARDS[k].u?k+1:null]).filter(k=>k&&!seen[k])});
for(const m in bad)console.log('BAD',m,bad[m].n,JSON.stringify(bad[m].x||''));
