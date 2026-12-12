export const wholesaleMinimumQty = (product: {supplier?:string; minimumOrderQty?:number; quantityStep?:number}) => {
 const step = Math.max(1, product.quantityStep || 1);
 const minimum = Math.max(product.minimumOrderQty || 1, product.supplier === 'rajkot' ? 100 : 1);
 return Math.ceil(minimum / step) * step;
};
export const normalizeWholesaleQty = (product: {supplier?:string; minimumOrderQty?:number; quantityStep?:number}, quantity:number) => Math.max(wholesaleMinimumQty(product), Math.ceil(quantity/(product.quantityStep || 1))*(product.quantityStep || 1));
// Stock that can actually be sold. Supplier-managed rows (stockManaged === false) have no
// local stock number, so their cap is unlimited and supplierInStock decides availability.
export const availableStock = (product: {stockManaged?:boolean;stock:number}) => product.stockManaged === false ? Infinity : Math.max(0, Math.floor(Number(product.stock) || 0));
// Largest quantity a customer may order, on the product step. 0 means nothing can be ordered
// because the shelf holds less than the minimum order quantity.
export const maxOrderQty = (product: {supplier?:string;minimumOrderQty?:number;quantityStep?:number;stockManaged?:boolean;stock:number}) => {
 const cap = availableStock(product);
 if (!Number.isFinite(cap)) return Infinity;
 const step = Math.max(1, product.quantityStep || 1);
 const minimum = wholesaleMinimumQty(product);
 if (cap < minimum) return 0;
 return Math.max(minimum, Math.floor(cap / step) * step);
};
// Keeps a requested quantity inside stock: never above what is on the shelf, never off the step.
export const clampOrderQty = (product: {supplier?:string;minimumOrderQty?:number;quantityStep?:number;stockManaged?:boolean;stock:number}, quantity:number) => {
 const cap = maxOrderQty(product);
 const normalized = normalizeWholesaleQty(product, quantity);
 return Number.isFinite(cap) ? Math.min(normalized, cap) : normalized;
};
export const wholesaleAvailability = (product: {browseOnly?:boolean;stockManaged?:boolean;supplierInStock?:boolean;stock:number}) => product.browseOnly !== true && product.supplierInStock !== false && (product.stockManaged === false ? product.supplierInStock === true : maxOrderQty(product) > 0);
export const quoteTotals = (items:{price:number;qty:number;rate:number}[]) => {
 const money=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
 const net=money(items.reduce((n,p)=>n+p.price*p.qty,0));
 const tax=money(items.reduce((n,p)=>n+money(p.price*p.qty*p.rate/100),0));
 return {net,tax,total:money(net+tax)};
};

// Presentation only: retain supplier/catalog data for inventory and sourcing.
export const customerProductText = (product: {supplier?:string}, text?:string) => {
 if (product.supplier !== 'rajkot') return text || '';
 return (text || '')
   .replace(/ali\s*rajkot|rajkot/gi, 'UDECS')
   .replace(/(?:manufacturer(?:\s+and\s+wholesaler)?|manufacturing|kitchenware\s+wholesaler)\s+in\s+UDECS/gi, 'Wholesale by UDECS');
};
export const customerProductTitle = (product: {supplier?:string;name:string;nameBn?:string}, language='en') =>
 customerProductText(product, language === 'bn' ? product.nameBn || product.name : product.name);
