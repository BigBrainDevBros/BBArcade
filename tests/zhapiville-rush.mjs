/* 守家门的记账规则：头一夜给木剑、不给钱；太快、跳夜、怪输入都不认。node tests/zhapiville-rush.mjs <拼好的网站文件夹，或者 games/zhapiville> */
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
// 自动上线只会给网站文件夹，游戏在它下面的 zhapiville/ 里
const AT = path.resolve(process.argv[2]), GAME = fs.existsSync(path.join(AT, 'src/rules/index.js')) ? AT : path.join(AT, 'zhapiville');
const R = await import(pathToFileURL(path.join(GAME, 'src/rules/index.js')).href); let bad = 0;
const now=Date.UTC(2026,11,28,3);
let s=R.newState({uid:'u',name:'a',town:'T1',slot:1,now});const t=(l,c)=>{if(!c)bad++;console.log(c?'  ✓':'  ✗',l)};
const go=(st,a,n)=>R.apply(st,a,n); let r=go(s,{type:'rush',night:1},now); t('夜1 ok',r.ok);t('木剑',r.state.inv.sword_wood===1);t('钱不变',r.state.coins===s.coins);t('经验不变',(r.state.xp||0)===(s.xp||0));
let r2=go(r.state,{type:'rush',night:2},now+1000);t('太快不行',!r2.ok);r2=go(r.state,{type:'rush',night:2},now+200000);t('夜2',r2.ok&&r2.state.xp===12);t('跳夜不行',!go(r.state,{type:'rush',night:5},now+200000).ok);
t('重打第一夜不再给剑',(go(r.state,{type:'rush',night:1},now+200000).state?.inv.sword_wood)===1);
for(const b of [null,5,'x',{night:1e9},{night:-1},{night:NaN},{night:'1'}]){try{const q=go(s,{type:'rush',...(b&&typeof b==='object'?b:{night:b})},now);t('怪输入 '+JSON.stringify(b)+' '+q.ok,!q.ok||q.state.rush.best===1)}catch(e){t('抛了 '+e.message,false)}}

const old = R.normalize ? R.normalize({ ...s, rush: 'x' }) : null; if (old) t('坏掉的记录当没守过', R.rushView(old).best === 0);
process.exit(bad ? 1 : 0);
