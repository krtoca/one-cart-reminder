import {createHash} from 'node:crypto';
export const MAX_CART_LINES=499;
const canonical=(value,type)=>{const raw=String(value??'');const pattern=new RegExp('^(?:gid://shopify/'+type+'/)?([1-9]\\d{0,19})$');const m=raw.match(pattern);return m?'gid://shopify/'+type+'/'+m[1]:null;};
const emailOf=v=>String(v??'').trim().toLowerCase();
const dateOf=v=>{const n=new Date(v);if(v==null||!Number.isFinite(n.getTime()))throw Error('INVALID_DATE');return n.toISOString();};
export const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function validateCapturedItems(items,itemCount){
 if(!Array.isArray(items)||items.length>MAX_CART_LINES||!Number.isSafeInteger(itemCount)||itemCount<0)throw Error('INVALID_OR_OVERSIZE_CART');
 const seen=new Set();let count=0;
 const normalized=items.map(item=>{
  const id=canonical(item?.variantId??item?.variant_id,'ProductVariant'),qty=item?.quantity;
  if(!id||!Number.isSafeInteger(qty)||qty<1||qty>9999||seen.has(id))throw Error('INVALID_OR_DUPLICATE_VARIANT');
  seen.add(id);count+=qty;return {id,qty};
 });
 if(count!==itemCount)throw Error('INCOMPLETE_CART');
 return normalized;
}
// All recent records including cleared/ordered must be read, not just active rows.
export function buildMigrationExport(rows,{shop,since}){
 if(!/^[a-z0-9-]+\.myshopify\.com$/.test(shop)||!Array.isArray(rows)||rows.length>20000)throw Error('MIGRATION_EXPORT_LIMIT');
 since=dateOf(since);
 const groups=new Map(),emails=new Map(),missingEmail=new Set(),skipped=[];
 for(const row of rows){
  if(row.shop!==shop)throw Error('SHOP_MISMATCH');
  const customerId=canonical(row.customerId,'Customer'),email=emailOf(row.customerEmail),capturedAt=dateOf(row.lastCapturedAt);
  if(capturedAt<since)continue;
  if(!customerId){if(email)missingEmail.add(email);skipped.push({customerId:null,reason:'MISSING_CUSTOMER_ID'});continue;}
  if(!groups.has(customerId))groups.set(customerId,[]);
  groups.get(customerId).push({...row,customerId,email,capturedAt});
  if(email){if(!emails.has(email))emails.set(email,new Set());emails.get(email).add(customerId);}
 }
 const carts=[];let totalLines=0;
 for(const [customerId,group] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
  group.sort((a,b)=>b.capturedAt.localeCompare(a.capturedAt)||String(a.id).localeCompare(String(b.id)));
  const r=group[0],skip=reason=>skipped.push({customerId,reason});
  if(!r.email||!/^\S+@[^\s@]+\.[^\s@]+$/.test(r.email)||r.email.length>254||group.some(x=>x.email!==r.email)||emails.get(r.email)?.size!==1||missingEmail.has(r.email)) {skip('AMBIGUOUS_CUSTOMER');continue;}
  if(group.length>1&&group[1].capturedAt===r.capturedAt){skip('AMBIGUOUS_LATEST');continue;}
  if(r.source==='INCOMPLETE_CAPTURE'){skip('INCOMPLETE_CAPTURE');continue;}
  if(r.orderedAt||r.itemCount===0){skip('CLEARED_OR_ORDERED');continue;}
  if(r.source!=='LOGGED_IN_CART'){skip('UNSUPPORTED_SOURCE');continue;}
  const addedAt=dateOf(r.lastItemAddedAt);if(addedAt<since||addedAt>r.capturedAt){skip('OLD_OR_INVALID_ACTIVITY');continue;}
  let items;try{items=validateCapturedItems(r.lineItems,r.itemCount);}catch(e){skip(e.message);continue;}
  if(!items.length){skip('EMPTY');continue;}
  totalLines+=items.length;if(totalLines>100000||carts.length>=2000)throw Error('MIGRATION_EXPORT_LIMIT');
  carts.push({customerId,email:r.email,sourceId:String(r.id),capturedAt:r.capturedAt,addedAt,itemCount:r.itemCount,items});
 }
 skipped.sort((a,b)=>String(a.customerId).localeCompare(String(b.customerId))||a.reason.localeCompare(b.reason));
 const payload={version:1,shop,since,carts,skipped};
 return {...payload,sourceSha256:digest(payload)};
}
