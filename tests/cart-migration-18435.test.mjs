import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCapturedItems,buildMigrationExport} from '../app/services/cart-migration-18435.mjs';
import fs from 'node:fs';
const shop='onetradingltd.myshopify.com',since='2026-12-01T00:00:00.000Z',date='2026-12-31T00:00:00.000Z';
const row=(id,extra={})=>({id:'r'+id,shop,customerId:String(id),customerEmail:'a'+id+'@example.test',lastCapturedAt:date,lastItemAddedAt:date,orderedAt:null,itemCount:1,lineItems:[{variantId:100,quantity:1}],source:'LOGGED_IN_CART',...extra});
test('499 rows accepted, 500 and legacy truncated counts rejected',()=>{
 const items=Array.from({length:499},(_,i)=>({variantId:i+1,quantity:2}));
 assert.equal(validateCapturedItems(items,998).length,499);assert.throws(()=>validateCapturedItems([...items,{variantId:500,quantity:1}],999));assert.throws(()=>validateCapturedItems(items.slice(0,50),998),/INCOMPLETE/);
 assert.throws(()=>validateCapturedItems([{variantId:100,quantity:1},{variantId:100,quantity:1}],2),/DUPLICATE/);
});
test('latest cleared, ordered and incomplete marker suppress older active cart',()=>{
 const old='2026-12-30T00:00:00.000Z';
 const s=buildMigrationExport([row(1,{lastCapturedAt:old}),row(1,{itemCount:0,lineItems:[]}),row(2,{lastCapturedAt:old}),row(2,{source:'INCOMPLETE_CAPTURE',itemCount:0,lineItems:[]}),row(3,{itemCount:2}),row(4),row(5,{orderedAt:date})],{shop,since});
 assert.deepEqual(s.carts.map(c=>c.customerId),['gid://shopify/Customer/4']);assert.deepEqual(s.skipped.map(r=>r.reason),['CLEARED_OR_ORDERED','INCOMPLETE_CAPTURE','INCOMPLETE_CART','CLEARED_OR_ORDERED']);
});
test('ambiguous email, missing identity and duplicate timestamps never exported; deterministic hash',()=>{
 const rows=[row(1),row(2,{customerEmail:'a1@example.test'}),row(3,{customerId:null}),row(4),row(4,{id:'duplicate'}),row(5)];
 const a=buildMigrationExport(rows,{shop,since}),b=buildMigrationExport([...rows].reverse(),{shop,since});
 assert.equal(a.sourceSha256,b.sourceSha256);assert.deepEqual(a.carts.map(c=>c.customerId),['gid://shopify/Customer/5']);
});
test('source route restricted; capture no silent truncation and saved sync protects incomplete rows',()=>{
 const route=fs.readFileSync('app/routes/api.headless.cart-migration.tsx','utf8'),capture=fs.readFileSync('app/services/cart-capture.server.ts','utf8'),sync=fs.readFileSync('app/services/cart-sync.server.ts','utf8');
 assert.match(route,/HEADLESS_CART_MIGRATION_ENABLED/);assert.match(route,/authorized\(/);assert.match(route,/lastCapturedAt:\{gte:d\}/);assert.doesNotMatch(route,/prisma\.customerCart\.(create|update|delete)/);
 assert.doesNotMatch(capture,/lineItems\.slice\(0, 50\)/);assert.match(capture,/INCOMPLETE_CAPTURE/);assert.match(sync,/incomplete_saved_cart/);
});
test('headless tracker can capture 499 rows as well',async()=>{
 const {normalizeSnapshot}=await import('../app/services/headless-cart-pilot.mjs');
 const rows=Array.from({length:499},(_,i)=>({id:'gid://shopify/ProductVariant/'+(i+1),qty:1}));
 assert.equal(normalizeSnapshot({shop,customerId:'gid://shopify/Customer/123456',email:'a@example.test',storeId:'default',revision:1,rows},shop).itemCount,499);
 assert.throws(()=>normalizeSnapshot({shop,customerId:'gid://shopify/Customer/123456',email:'a@example.test',storeId:'default',revision:1,rows:[...rows,{id:'gid://shopify/ProductVariant/500',qty:1}]},shop));
});
