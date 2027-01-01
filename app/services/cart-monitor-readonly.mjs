// Read-only legacy monitor. Latest authoritative capture per identity, never resurrect an
// older positive cart when a newer record says empty, incomplete or cleared.
const gid=v=>{const s=String(v||'');return /^(?:gid:\/\/shopify\/Customer\/)?[1-9]\d{0,19}$/.test(s)?'gid://shopify/Customer/'+s.split('/').pop():null;};
const email=v=>String(v||'').trim().toLowerCase();
const cents=v=>{const s=String(v??'');if(!/^\d+(?:\.\d{1,2})?$/.test(s))return null;const [a,b='']=s.split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));return Number.isSafeInteger(n)?n:null;};
export function legacyMonitor(records,{page=1,search='',now=Date.now()}={}){
 // Identity aliases only when the email maps unambiguously to one verified customer ID.
 const owners=new Map();
 for(const r of records){const e=email(r.customerEmail),id=gid(r.customerId);if(e&&id){if(!owners.has(e))owners.set(e,new Set());owners.get(e).add(id);}}
 const seen=new Set(),active=[];let ambiguous=0;
 for(const r of [...records].sort((a,b)=>new Date(b.lastCapturedAt)-new Date(a.lastCapturedAt)||Number(!!b.orderedAt||b.source!=='LOGGED_IN_CART'||b.itemCount<=0)-Number(!!a.orderedAt||a.source!=='LOGGED_IN_CART'||a.itemCount<=0)||String(a.id).localeCompare(String(b.id)))){
  const e=email(r.customerEmail),ids=owners.get(e),id=gid(r.customerId);
  if(!id&&ids?.size>1){ambiguous++;continue;}
  const key=id||(ids?.size===1?[...ids][0]:e?'email:'+e:null);
  if(!key||seen.has(key))continue;seen.add(key);
  if(r.orderedAt||r.source!=='LOGGED_IN_CART'||!Number.isSafeInteger(r.itemCount)||r.itemCount<=0)continue;
  const capturedAt=new Date(r.lastCapturedAt).toISOString();
  const lines=Array.isArray(r.lineItems)?r.lineItems.slice(0,499).map(i=>({product:String(i?.title||'').slice(0,300),variant:String(i?.variantTitle||i?.variant_title||'').slice(0,200),sku:String(i?.sku||'').slice(0,120),qty:Number(i?.quantity),priceCents:cents(i?.price??i?.unitPrice)})).filter(i=>Number.isSafeInteger(i.qty)&&i.qty>0):[];
  active.push({id:r.id,customerId:id||(ids?.size===1?[...ids][0]:null),customerEmail:e,itemCount:r.itemCount,capturedAt,subtotalCents:cents(r.subtotal),currency:/^[A-Z]{3}$/.test(r.currencyCode||'')?r.currencyCode:null,lines,complete:lines.reduce((n,l)=>n+l.qty,0)===r.itemCount});
 }
 const filtered=active.filter(r=>!search||r.customerEmail.includes(search.toLowerCase())||String(r.customerId||'').includes(search));
 return {active:active.length,recent:active.filter(r=>Date.parse(r.capturedAt)<=now&&now-Date.parse(r.capturedAt)<=30*60000).length,total:filtered.length,page,ambiguous,carts:filtered.slice((page-1)*25,page*25)};
}
