import {createHash} from 'node:crypto';
const numeric=(value,type)=>String(value??'').match(new RegExp('^(?:gid://shopify/'+type+'/)?([1-9][0-9]*)$'))?.[1]||null;
export function customerIdentity(email,id){
 const n=numeric(id,'Customer');
 return n?[{customerId:n},{customerId:'gid://shopify/Customer/'+n},...(email?[{customerId:null,customerEmail:email}]:[])]:email?[{customerId:null,customerEmail:email}]:[];
}
export function cartSignature(rows){
 if(!Array.isArray(rows)||!rows.length)return '';
 const map=new Map();
 for(const row of rows){const id=numeric(row.variantId??row.variant_id??row.id,'ProductVariant'),qty=Number(row.quantity);if(!id||!Number.isSafeInteger(qty)||qty<=0)return '';map.set(id,(map.get(id)||0)+qty);}
 return [...map].sort(([a],[b])=>a.localeCompare(b)).map(([id,qty])=>id+':'+qty).join('|');
}
export const cartToken=value=>String(value||'').trim().split('?')[0];
export function staleOrderCapture(marker,token,rows){
 const a=cartToken(marker.cartToken),b=cartToken(token),sig=cartSignature(rows);
 return Boolean(sig&&sig===cartSignature(marker.lineItems)&&(!a||!b||a===b));
}
export async function clearOrderCarts(db,shop,payload){
 const placedAt=new Date(payload.created_at||'');
 const email=String(payload.email||payload.contact_email||payload.customer?.email||'').trim().toLowerCase();
 const id=numeric(payload.customer?.admin_graphql_api_id??payload.customer?.id??payload.customer_id,'Customer');
 const orderId=numeric(payload.admin_graphql_api_id??payload.id,'Order');
 const OR=customerIdentity(email,id);
 if(!orderId||!OR.length||!Number.isFinite(placedAt.getTime()))return {skipped:true};
 const data={orderedAt:placedAt,itemCount:0,subtotal:null,lineItems:[],source:"ORDER_CLEARED_CART"};
 const lines=(payload.line_items||[]).map(x=>({variantId:String(x.variant_id??''),quantity:x.quantity}));
 return db.$transaction(async tx=>{
  const carts=await tx.customerCart.updateMany({where:{shop,orderedAt:null,lastItemAddedAt:{lte:placedAt},OR},data});
  if(id&&email&&cartSignature(lines)){
   const markerId='ow-order-clear-'+createHash('sha256').update(shop+':'+orderId).digest('hex');
   await tx.customerCart.upsert({where:{id:markerId},update:{},create:{id:markerId,shop,customerId:id,customerEmail:email,cartToken:cartToken(payload.cart_token)||null,source:'ORDER_CLEAR_MARKER',itemCount:0,lineItems:lines,orderedAt:placedAt,lastCapturedAt:placedAt,lastItemAddedAt:placedAt}});
  }
  const checkouts=await tx.abandonedCheckoutReminder.updateMany({where:{shop,checkoutCompletedAt:null,checkoutUpdatedAt:{lte:placedAt},OR},data:{checkoutCompletedAt:placedAt,lastSyncedAt:new Date()}});
  return {cartCount:carts.count,checkoutCount:checkouts.count};
 });
}
