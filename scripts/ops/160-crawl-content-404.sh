#!/bin/bash
# Лише читання: обхід усіх опублікованих сторінок SK і BK, перевірка картинок/файлів /content/ на 404 (після ops 159).
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const {db}=require('./src/db');const http=require('http');
const get=(host,p)=>new Promise(res=>{const rq=http.get({host:'127.0.0.1',port:3100,path:p,headers:{Host:host}},r=>{let b=[];r.on('data',c=>b.push(c));r.on('end',()=>res({s:r.statusCode,t:Buffer.concat(b)}));});rq.on('error',()=>res({s:0,t:Buffer.alloc(0)}));rq.setTimeout(20000,()=>rq.destroy());});
(async()=>{for(const [id,host] of [['sk','smart-keys.com.ua'],['bk','buykey.com.ua']]){
 const pages=db.prepare('SELECT path FROM pages WHERE site=? AND published=1').all(id).map(r=>r.path).concat(['/store-reviews/','/ru/store-reviews/','/cart/']);
 const refs=new Map();let perr=[];
 for(let i=0;i<pages.length;i+=8){await Promise.all(pages.slice(i,i+8).map(async p=>{const r=await get(host,encodeURI(p));if(r.s>=400||r.s===0){perr.push(r.s+' '+p);return;}const t=r.t.toString();for(const m of t.matchAll(/(?:src|href|srcset|content|data-src)=\"([^\"]+)\"/g)){for(const part of m[1].split(',')){const u=part.trim().split(' ')[0];if(/^\/content\//.test(u)||/^https?:\/\/(www\.)?(smart-keys|buykey)\.com\.ua\/content\//.test(u)){const k=u.replace(/^https?:\/\/[^/]+/,'');if(!refs.has(k))refs.set(k,p);}}}for(const m of t.matchAll(/url\((?:&quot;|'|\")?(\/content\/[^)'\"&]+)/g)){if(!refs.has(m[1]))refs.set(m[1],p);}}));}
 const bad=[];const ks=[...refs.keys()];
 for(let i=0;i<ks.length;i+=16){await Promise.all(ks.slice(i,i+16).map(async k=>{const r=await get(host,k);if(r.s!==200||r.t.length<100)bad.push(r.s+' '+r.t.length+' '+k+' <- '+refs.get(k));}));}
 console.log(id,'pages',pages.length,'page errors',perr.length,perr.slice(0,5).join(' | '),'content refs',ks.length,'broken',bad.length);bad.slice(0,20).forEach(b=>console.log('  ',b));
}})();
"
