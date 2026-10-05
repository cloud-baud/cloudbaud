// Part 1 - Get ALL emails from Resend RECEIVING (inbound) + SENDING (outbound) - no Supabase
// Your screenshot is /emails/receiving - that's the inbound API, different from /emails
import process from 'node:process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadEnv(p){try{if(!fs.existsSync(p))return;fs.readFileSync(p,'utf8').split('\n').forEach(l=>{l=l.trim();if(!l||l.startsWith('#'))return;const i=l.indexOf('=');if(i==-1)return;const k=l.slice(0,i).trim();let v=l.slice(i+1).trim().replace(/^["']|["']$/g,'');if(!process.env[k])process.env[k]=v;})}catch{}}
loadEnv(path.join(__dirname,'..','..','.env'));

const OUT = path.join(__dirname,'..','data','emails','cloudbaud.com');
const RAW = path.join(OUT,'raw');
if(!fs.existsSync(OUT)) fs.mkdirSync(OUT,{recursive:true});
if(!fs.existsSync(RAW)) fs.mkdirSync(RAW,{recursive:true});

const KEY = process.env.RESEND_API_KEY;
if(!KEY){ console.error('Missing RESEND_API_KEY'); process.exit(1); }

async function fetchAllReceiving() {
  console.log('=== Fetching RECEIVING (inbound) emails - this is what your screenshot shows ===');
  let all = [];
  let after = null;
  let page = 1;
  
  while(true){
    const url = `https://api.resend.com/emails/receiving?limit=100${after?`&after=${after}`:''}`;
    console.log(`Receiving page ${page}: ${url}`);
    const res = await fetch(url,{headers:{Authorization:`Bearer ${KEY}`}});
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { console.log(`Receiving error: ${text.slice(0,500)}`); break; }
    const data = json.data||[];
    console.log(`  -> Got ${data.length} receiving emails, has_more=${json.has_more}`);
    if(data.length===0) break;
    all.push(...data);
    if(!json.has_more) break;
    after = data[data.length-1].id;
    page++;
    if(page>100) break;
  }
  console.log(`Total RECEIVING: ${all.length}`);
  return all;
}

async function fetchAllSending() {
  console.log('\n=== Fetching SENDING (outbound) emails - magic links ===');
  let all = [];
  let after = null;
  let page = 1;
  while(true){
    const url = `https://api.resend.com/emails?limit=100${after?`&after=${after}`:''}`;
    console.log(`Sending page ${page}`);
    const res = await fetch(url,{headers:{Authorization:`Bearer ${KEY}`}});
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { console.log(`Sending error: ${text.slice(0,500)}`); break; }
    const data = json.data||[];
    console.log(`  -> Got ${data.length} sending, has_more=${json.has_more}`);
    if(data.length===0) break;
    all.push(...data);
    if(!json.has_more) break;
    after = data[data.length-1].id;
    page++;
    if(page>50) break;
  }
  console.log(`Total SENDING: ${all.length}`);
  return all;
}

const receiving = await fetchAllReceiving();
const sending = await fetchAllSending();

console.log(`\nFetching full bodies for ${receiving.length} receiving emails...`);
let messages = [];
for(const m of receiving){
  try{
    const r2 = await fetch(`https://api.resend.com/emails/receiving/${m.id}`,{headers:{Authorization:`Bearer ${KEY}`}});
    const full = JSON.parse(await r2.text());
    const msg = {
      id: m.id,
      from: full?.from || m.from,
      to: full?.to || m.to,
      subject: full?.subject || m.subject || '(no subject)',
      preview: (full?.text||full?.html||m.subject||'').slice(0,200),
      body: full?.html || full?.text || '',
      text: full?.text || '',
      createdAt: m.created_at || full?.created_at,
      direction: 'inbound',
      type: 'receiving',
      status: 'received'
    };
    messages.push(msg);
    fs.writeFileSync(path.join(RAW, `${m.id}.json`), JSON.stringify(msg,null,2));
  }catch(e){ console.log(`skip receiving ${m.id}: ${e.message}`); }
}

console.log(`\nFetching full bodies for ${sending.length} sending emails...`);
for(const m of sending){
  try{
    const r2 = await fetch(`https://api.resend.com/emails/${m.id}`,{headers:{Authorization:`Bearer ${KEY}`}});
    const full = JSON.parse(await r2.text());
    const msg = {
      id: m.id,
      from: m.from,
      to: m.to,
      subject: m.subject || '(no subject)',
      preview: (full?.html||full?.text||m.subject||'').slice(0,200),
      body: full?.html || full?.text || '',
      createdAt: m.created_at,
      direction: 'outbound',
      type: 'sending'
    };
    messages.push(msg);
    fs.writeFileSync(path.join(RAW, `${m.id}.json`), JSON.stringify(msg,null,2));
  }catch(e){ console.log(`skip sending ${m.id}`); }
}

messages.sort((a,b)=> new Date(b.createdAt)-new Date(a.createdAt));

fs.writeFileSync(path.join(OUT,'inbox-list.json'), JSON.stringify({messages, count: messages.length, receiving_count: receiving.length, sending_count: sending.length, syncedAt: new Date().toISOString()},null,2));
fs.writeFileSync(path.join(OUT,'sent-list.json'), JSON.stringify({messages: messages.filter(m=>m.direction==='outbound')},null,2));

console.log(`\nWrote ${messages.length} total messages (${receiving.length} receiving + ${sending.length} sending) to inbox-list.json`);
console.log(`First: ${messages[0]?.subject} from ${messages[0]?.from}`);
console.log(`Last: ${messages[messages.length-1]?.subject}`);
