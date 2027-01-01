export const MAX_CART_LINES:number;
export function validateCapturedItems(items:unknown,itemCount:number):{id:string;qty:number}[];
export function buildMigrationExport(rows:any[],options:{shop:string;since:string}):{version:number;shop:string;since:string;carts:any[];skipped:any[];sourceSha256:string};
export function digest(v:unknown):string;
