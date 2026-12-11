export function validProductId(id: unknown): id is string;
export function productPath(id: string): string;
export function routeProductId(path: string): string;
export function html(text: unknown): string;
export function legacyProduct<T extends {id:string;sku:string}>(index:T[], hash:string):T|null;
export function publicImage(product:{imageUrl?:string;photos?:string[]},origin?:string):string|undefined;
export function verifiedProductImage(product:{id:string;imageUrl?:string;photos?:string[]}):Promise<string|undefined>;
