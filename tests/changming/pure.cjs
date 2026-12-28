// 推荐不改动真的那一局、不看没亮出来的牌、同一局面给同一个答案
const B=require('./bot.cjs')((process.env.SRC || require('path').join(__dirname, '../../games/changming')),{policy:(c)=>{const T=CM.tactics,ser=()=>JSON.stringify([c.player,c.enemies.map(e=>Object.assign({},e,{def:0,moves:0})),c.hand,c.drawPile,c.exh,c.energy,c.rng.s,c.turn,c.playSeq,c.run]);
 const t=T.BUILTIN[n++%6],a=ser(),x=T.suggest(c,c.run,t);if(ser()!==a)bad.mut++;const y=T.suggest(c,c.run,t);if(JSON.stringify(x)!==JSON.stringify(y))bad.det++;
 const unk=c.drawPile.map((k,i)=>[k,i]).filter(z=>!z[0].known),ids=c.drawPile.slice(),rs=c.rng.s;const sh=unk.map(z=>z[0]).reverse();unk.forEach((z,i)=>{c.drawPile[z[1]]=sh[i];});c.rng.s=(rs+99)>>>0;
 const z=T.suggest(c,c.run,t);c.drawPile=ids;c.rng.s=rs;if(JSON.stringify(x)!==JSON.stringify(z))bad.peek++;
 const h=new Set(c.hand.map(k=>k.uid));x.forEach((s,i)=>{if(!h.has(s.uid)&&!c.exh.concat(c.drawPile.filter(k=>k.known)).some(k=>k.uid===s.uid))bad.leak++;if(!s.why||/undefined|NaN/.test(s.why))bad.why++;why[s.why.replace(/\d+/g,'#').replace(/打倒.*/,'打倒')]=(why[s.why.replace(/\d+/g,'#').replace(/打倒.*/,'打倒')]||0)+1;});return x[0]||null;}});
const CM=B.CM;let n=0;const bad={mut:0,det:0,peek:0,leak:0,why:0},why={};for(let i=0;i<+process.argv[2];i++)B.runOne('pure'+i,5,{},i%8);console.log(n,JSON.stringify(bad));console.log(JSON.stringify(why));
