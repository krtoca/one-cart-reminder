import type { ActionFunctionArgs } from "@remix-run/node";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";
import { clearOrderCarts } from "../services/order-cart-clear-184351.mjs";

export async function action({ request }: ActionFunctionArgs) {
  const { shop, payload } = await authenticate.webhook(request);
  const result = await clearOrderCarts(prisma, shop, payload);
  console.log("orders/create cart clear", { shop, ...result });
  return new Response("OK");
}
