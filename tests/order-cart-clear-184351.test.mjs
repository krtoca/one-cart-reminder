import test from 'node:test';
import assert from 'node:assert/strict';
import {clearOrderCarts,staleOrderCapture,customerIdentity} from '../app/services/order-cart-clear-184351.mjs';
test('order webhook uses exact customer and order creation cutoff, idempotent marker',async()=>{
 const calls=[];const tx={customerCart:{updateMany:async x=>(calls.push(x),{count:1}),upsert:async x=>calls.push(x)},abandonedCheckoutReminder:{updateMany:async x=>(calls.push(x),{count:1})}};
 const db={$transaction:async cb=>cb(tx)};
 const order={id:123,customer:{id:456,email:'x@example.test'},created_at:'2026-12-31T15:00:00Z',processed_at:'2026-12-31T16:00:00Z',line_items:[{variant_id:9,quantity:2}],cart_token:'token'};
 await clearOrderCarts(db,'shop',order);await clearOrderCarts(db,'shop',order);
 assert.equal(calls[0].where.lastItemAddedAt.lte.toISOString(),order.created_at.replace('Z','.000Z'));
 assert.deepEqual(calls[0].where.OR,customerIdentity('x@example.test','456'));
 assert.equal(calls[1].where.id,calls[4].where.id);assert.deepEqual(calls[1].update,{});
 assert.equal(calls[2].where.checkoutUpdatedAt.lte.toISOString(),calls[0].where.lastItemAddedAt.lte.toISOString());
 assert.equal(staleOrderCapture(calls[1].create,'token?key=abc',[{variantId:'gid://shopify/ProductVariant/9',quantity:2}]),true);
 assert.equal(staleOrderCapture(calls[1].create,'new',[{variantId:'9',quantity:2}]),false);
 assert.equal(staleOrderCapture(calls[1].create,'token',[{variantId:'9',quantity:3}]),false);
 assert.equal((await clearOrderCarts(db,'shop',{...order,created_at:'bad'})).skipped,true);
});
