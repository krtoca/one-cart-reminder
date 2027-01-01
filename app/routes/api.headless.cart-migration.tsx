import type {ActionFunctionArgs} from '@remix-run/node';
import {json} from '@remix-run/node';
import prisma from '../db.server';
import {authorized} from '../services/headless-cart-pilot.mjs';
import {buildMigrationExport} from '../services/cart-migration-18435.mjs';
const reply=(value:unknown,status=200)=>json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function action({request}:ActionFunctionArgs){
 const shop=process.env.HEADLESS_CART_CAPTURE_SHOP||'';
 if(request.method!=='POST')return reply({error:'Method not allowed'},405);
 if(process.env.HEADLESS_CART_MIGRATION_ENABLED!=='true'||!authorized(request.headers.get('authorization'),process.env.HEADLESS_REMINDER_ADMIN_TOKEN)||!/^[a-z0-9-]+\.myshopify\.com$/.test(shop))return reply({error:'Unauthorized'},401);
 try{
  const since=new URL(request.url).searchParams.get('since')||'';
  const d=new Date(since);
  if(!Number.isFinite(d.getTime())||d.toISOString()!==since||d.getTime()>Date.now()||Date.now()-d.getTime()>366*86400000)return reply({error:'Invalid since UTC'},400);
  const rows=await prisma.customerCart.findMany({where:{shop,lastCapturedAt:{gte:d}},take:20001,orderBy:[{lastCapturedAt:'desc'},{id:'asc'}],select:{id:true,shop:true,customerId:true,customerEmail:true,lineItems:true,itemCount:true,source:true,lastCapturedAt:true,lastItemAddedAt:true,orderedAt:true}});
  return reply(buildMigrationExport(rows,{shop,since}));
 }catch{return reply({error:'Cart migration export unavailable or exceeds safe limit'},503);}
}
