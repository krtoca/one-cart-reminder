export function customerIdentity(email:string,id?:unknown):any[];
export function cartSignature(rows:unknown):string;
export function cartToken(value:unknown):string;
export function staleOrderCapture(marker:any,token:unknown,rows:unknown):boolean;
export function clearOrderCarts(db:any,shop:string,payload:any):Promise<any>;
