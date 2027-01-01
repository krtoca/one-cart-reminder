import { shopifyGraphQL } from "../lib/shopify-admin.server";

export async function customerHasOrderSince(params: { shop: string; email: string; customerId?: string|null; since: Date }) {
  const iso = params.since.toISOString();
  const n=String(params.customerId||"").match(/^(?:gid:\/\/shopify\/Customer\/)?([1-9][0-9]*)$/)?.[1];
  if(n){
    const id="gid://shopify/Customer/"+n;
    const data=await shopifyGraphQL<any>(params.shop,`query LatestCustomerOrder($id:ID!){customer(id:$id){id orders(first:1,sortKey:CREATED_AT,reverse:true){nodes{createdAt}}}}`,{id});
    if(data?.customer?.id!==id||!Array.isArray(data.customer.orders?.nodes))throw new Error("CUSTOMER_ORDER_UNVERIFIED");
    const latest=data.customer.orders.nodes[0];
    if(!latest)return false;
    const time=Date.parse(latest.createdAt);
    if(!Number.isFinite(time))throw new Error("CUSTOMER_ORDER_UNVERIFIED");
    return time>=params.since.getTime();
  }
  if(!/^[^\s"\\]+@[^\s"\\]+$/.test(params.email))throw new Error("CUSTOMER_EMAIL_UNVERIFIED");
  const queryString = `email:"${params.email}" created_at:>=${iso}`;
  const query = `#graphql
    query OrdersSince($query: String!) {
      orders(first: 1, query: $query, sortKey: CREATED_AT, reverse: true) {
        nodes { id createdAt }
      }
    }
  `;

  const data = await shopifyGraphQL<any>(params.shop, query, { query: queryString });
  if(!Array.isArray(data?.orders?.nodes))throw new Error("CUSTOMER_ORDER_UNVERIFIED");
  return Boolean(data.orders.nodes.length);
}
