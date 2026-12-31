#!/bin/bash
cd /opt/crm
node -e "
const cfg=require('./src/config');const {ImapFlow}=require('imapflow');
(async()=>{const c=new ImapFlow({host:cfg.get('MAIL_IMAP_HOST')||'imap.gmail.com',port:993,secure:true,auth:{user:cfg.get('MAIL_USER'),pass:cfg.get('MAIL_PASS')},logger:false});
await c.connect();await c.mailboxOpen('INBOX',{readOnly:true});
for await (const m of c.fetch({since:new Date('2026-12-30T20:00:00Z')},{envelope:true})) console.log(m.envelope.date.toISOString(),(m.envelope.from[0]||{}).address,'|',(m.envelope.subject||'').slice(0,60));
await c.logout();})().catch(e=>console.error('ERR',e.message));
" 2>&1 | head -40
ss -tnp | grep -E ':993' | head
