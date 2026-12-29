import React, { useState } from 'react';
import { useStore } from '../../context/StoreContext';
import { Product } from '../../types';
import { ProductIcon } from '../common/ProductIcon';
import { RowActions, ConfirmDialog } from './RowActions';
import { ProductEditDialog } from './ProductEditDialog';
import { auth } from '../../firebase/config';
import { fetchInventoryCost, inr, type InventoryCostSummary } from '../../lib/inventoryCost';
import { ORDER_SERVICE_ORIGIN } from '../../customer-stage/orderRuntime';
import {
  Boxes,
  Plus,
  Minus,
  AlertTriangle,
  Search,
  CheckCircle,
  Tag,
  DollarSign,
  Package,
  Layers,
  Trash2,
} from 'lucide-react';

export const AdminInventory: React.FC = () => {
  const {
    products,
    updateProductStock,
    updateProduct,
    deleteProduct,
    addProduct,
    formatPrice,
    addAuditLog,
    language,
  } = useStore();

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showAddModal, setShowAddModal] = useState(false);
  // Boss 5:25 PM: har row par Edit aur Delete (English labels, tap-friendly).
  const [editProd, setEditProd] = useState<Product | null>(null);
  const [delProd, setDelProd] = useState<Product | null>(null);
  const [actBusy, setActBusy] = useState(false);
  const [rowSaved, setRowSaved] = useState<string>('');
  const [actMsg, setActMsg] = useState('');

  // Boss 5:43 PM: stock/alert writes server par jaate hain, audit bhi banta hai,
  // aur save ke baad server se padhi hui value hi dikhti hai (optimistic nahi).
  const [stockView, setStockView] = useState<Record<string, { stock: number; minStockAlert: number; price: number; originalPrice: number }>>({});
  const [draft, setDraft] = useState<Record<string, { stock?: string; price?: string; mrp?: string }>>({});
  const [invMsg, setInvMsg] = useState('');
  const [adjProd, setAdjProd] = useState<Product | null>(null);
  const [adjDelta, setAdjDelta] = useState('');
  const [adjAlert, setAdjAlert] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjOpen, setAdjOpen] = useState(false);
  // Boss 5:45 PM: bulk edit - kai products select karke ek saath price/stock/MRP.
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [bulkField, setBulkField] = useState<'price' | 'mrp' | 'stock'>('price');
  const [bulkValue, setBulkValue] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMsg, setBulkMsg] = useState('');

  // Boss 25 Dec 4:12 PM: total inventory cost = supplier cost price x current stock.
  // Cost price Wukusy sync se aata hai; jis product ka cost nahi pata woh alag count
  // hota hai aur total se bahar rehta hai - 0 nahi maana jata.
  const [costSum, setCostSum] = useState<InventoryCostSummary | null>(null);
  const [costErr, setCostErr] = useState('');
  const [costBusy, setCostBusy] = useState(false);
  async function loadCost(force = false) {
    setCostBusy(true); setCostErr('');
    try { setCostSum(await fetchInventoryCost(force)); }
    catch (e: any) { setCostErr(String((e && e.message) || 'Inventory cost could not be read.')); }
    finally { setCostBusy(false); }
  }
  React.useEffect(() => { void loadCost(false); }, []);

  async function invPost(path: string, body: any) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Sign in again to save inventory.');
    const r = await fetch(ORDER_SERVICE_ORIGIN + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((d && d.error) || ('Save failed (' + r.status + ')'));
    return d as any;
  }

  async function saveStock(prod: Product, delta: number, reason: string) {
    setActBusy(true); setInvMsg('');
    try {
      const d = await invPost('/api/owner/stock-adjust', { productId: prod.id, delta, reason });
      setStockView(v => ({ ...v, [prod.id]: { stock: Number(d.verified.stock), minStockAlert: Number(d.verified.minStockAlert), price: Number(d.verified.price), originalPrice: Number(d.verified.originalPrice) } }));
      setInvMsg('Stock saved for ' + prod.name + ': ' + d.verified.stock + ' units (confirmed on server).');
    } catch (e: any) { setInvMsg(String(e?.message || e)); }
    finally { setActBusy(false); }
  }

  async function saveAlert(prod: Product, minStockAlert: number) {
    setActBusy(true); setInvMsg('');
    try {
      const d = await invPost('/api/owner/product-patch', { productId: prod.id, minStockAlert });
      setStockView(v => ({ ...v, [prod.id]: { stock: Number(d.verified.stock), minStockAlert: Number(d.verified.minStockAlert), price: Number(d.verified.price), originalPrice: Number(d.verified.originalPrice) } }));
      setInvMsg('Low-stock alert saved for ' + prod.name + ': ' + d.verified.minStockAlert + ' units (confirmed on server).');
    } catch (e: any) { setInvMsg(String(e?.message || e)); }
    finally { setActBusy(false); }
  }

  function draftOf(p: Product) {
    const sv = stockView[p.id];
    const d = draft[p.id] || {};
    return {
      stock: d.stock !== undefined ? d.stock : String(sv ? sv.stock : p.stock),
      price: d.price !== undefined ? d.price : String(sv ? sv.price : p.price),
      mrp: d.mrp !== undefined ? d.mrp : String((sv ? sv.originalPrice : p.originalPrice) || ''),
    };
  }
  function setDraftField(id: string, field: 'stock' | 'price' | 'mrp', v: string) {
    setDraft(d => ({ ...d, [id]: { ...d[id], [field]: v.replace(/[^0-9]/g, '') } }));
  }

  // Boss 5:45 PM: stock + price + MRP ek hi row se save; server transaction + audit;
  // save ke baad server se padhi hui value hi dikhti hai. Price MRP se zyada nahi.
  async function saveFields(p: Product) {
    const d = draftOf(p);
    const sv = stockView[p.id];
    const cur = { stock: sv ? sv.stock : p.stock, price: sv ? sv.price : p.price, mrp: sv ? sv.originalPrice : (p.originalPrice || 0) };
    const st = Number(d.stock), pr = Number(d.price), mr = Number(d.mrp || 0);
    if (!Number.isInteger(st) || st < 0) { setInvMsg('Enter a whole stock quantity of 0 or more.'); return; }
    if (!Number.isInteger(pr) || pr < 1) { setInvMsg('Enter a selling price of at least 1 rupee.'); return; }
    if (mr > 0 && pr > mr) { setInvMsg('Selling price cannot be more than MRP. Fix the MRP first.'); return; }
    const body: any = { productId: p.id };
    if (st !== cur.stock) body.stock = st;
    if (pr !== cur.price) body.price = pr;
    if (mr !== cur.mrp) body.originalPrice = mr;
    if (Object.keys(body).length === 1) { setInvMsg('Nothing changed for ' + p.name + '.'); return; }
    setActBusy(true); setInvMsg('');
    try {
      const res = await invPost('/api/owner/product-patch', body);
      const vv = { stock: Number(res.verified.stock), minStockAlert: Number(res.verified.minStockAlert), price: Number(res.verified.price), originalPrice: Number(res.verified.originalPrice) };
      setStockView(v => ({ ...v, [p.id]: vv }));
      setDraft(dd => { const n = { ...dd }; delete n[p.id]; return n; });
      setInvMsg('Saved for ' + p.name + ': stock ' + vv.stock + ', price Rs' + vv.price + ', MRP Rs' + vv.originalPrice + ' (confirmed on server).');
      setRowSaved(p.id); window.setTimeout(() => setRowSaved(cur => (cur === p.id ? '' : cur)), 1800);
    } catch (e: any) { setInvMsg(String(e?.message || e)); }
    finally { setActBusy(false); }
  }

  async function applyBulk() {
    const ids = Object.keys(sel).filter(k => sel[k]);
    if (!ids.length) { setBulkMsg('Select at least one product.'); return; }
    const v = Number(bulkValue);
    if (!Number.isInteger(v) || v < 0) { setBulkMsg('Enter a whole number of 0 or more.'); return; }
    if (bulkField !== 'stock' && v < 1) { setBulkMsg('Price and MRP must be at least 1 rupee.'); return; }
    setActBusy(true); setBulkMsg('Saving ' + ids.length + ' product(s)...');
    const key = bulkField === 'mrp' ? 'originalPrice' : bulkField;
    let ok = 0; const fails: string[] = [];
    for (const id of ids) {
      const prod = products.find(p => p.id === id);
      try {
        const res = await invPost('/api/owner/product-patch', { productId: id, [key]: v });
        const vv = { stock: Number(res.verified.stock), minStockAlert: Number(res.verified.minStockAlert), price: Number(res.verified.price), originalPrice: Number(res.verified.originalPrice) };
        setStockView(prev => ({ ...prev, [id]: vv }));
        setDraft(dd => { const n = { ...dd }; delete n[id]; return n; });
        ok++;
      } catch (e: any) {
        fails.push((prod ? prod.sku : id) + ': ' + String(e?.message || e));
      }
    }
    setActBusy(false);
    setBulkMsg('Saved ' + ok + ' product(s) on the server.' + (fails.length ? ' ' + fails.length + ' failed - ' + fails.slice(0, 3).join(' | ') : ''));
    if (!fails.length) { setSel({}); setBulkOpen(false); setBulkValue(''); }
  }

  async function doArchive(p: Product) {
    setActBusy(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Could not delete - your session may have expired. Reload and sign in again.');
      const r = await fetch(ORDER_SERVICE_ORIGIN + '/api/owner/product-archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ productId: p.id }),
      });
      const dd = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((dd && dd.error) || ('Delete failed (' + r.status + ')'));
      if (!dd.hidden) throw new Error('Delete did not confirm on the server. Refresh and check.');
      setActMsg('Deleted from udecs.store: ' + p.name);
      setDelProd(null);
    } catch (e: any) {
      setActMsg('Delete not confirmed: ' + (e?.message || String(e)));
    } finally {
      setActBusy(false);
    }
  }
  // Owner asked for the ERP-style batch view: 24 rows per page so a 1,100+ product
  // catalog does not render every row at once on a phone.
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 24;

  // New Product Form State
  const [newProduct, setNewProduct] = useState<Partial<Product>>({
    name: '',
    nameBn: '',
    category: 'kitchen',
    price: 1500,
    wholesalePrice: 1100,
    minWholesaleQty: 10,
    stock: 50,
    minStockAlert: 10,
    hsn: '7323',
    gstRate: 18,
    weightKg: 0.5,
    imageIcon: 'i-pot',
    description: '',
    descriptionBn: '',
  });

  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.nameBn.includes(searchTerm) ||
      p.sku.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = categoryFilter === 'all' || p.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const pageCount = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageProducts = filteredProducts.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE);

  const handleStockAdjust = (product: Product, delta: number) => {
    alert('Legacy stock writes are paused until transactional stock-ledger validation is ready. No change saved.');return;
    const newQty = Math.max(0, product.stock + delta);
    updateProductStock(product.id, newQty);
  };

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    alert('Use Product listing for reviewed owner additions. Legacy inventory creation is paused.');return;
    if (!newProduct.name || !newProduct.nameBn) {
      alert('Please provide product name in English and Bengali.');
      return;
    }

    const sku = `UD-${newProduct.category?.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    const productToSave: Product = {
      id: `prod-${Date.now()}`,
      sku,
      name: newProduct.name || '',
      nameBn: newProduct.nameBn || '',
      nameHi: newProduct.name || '',
      category: (newProduct.category as any) || 'kitchen',
      price: Number(newProduct.price) || 999,
      wholesalePrice: Number(newProduct.wholesalePrice) || 750,
      minWholesaleQty: Number(newProduct.minWholesaleQty) || 10,
      stock: Number(newProduct.stock) || 50,
      minStockAlert: Number(newProduct.minStockAlert) || 10,
      hsn: newProduct.hsn || '7323',
      gstRate: Number(newProduct.gstRate) || 18,
      weightKg: Number(newProduct.weightKg) || 0.5,
      rating: 4.9,
      reviewsCount: 1,
      imageIcon: newProduct.imageIcon || 'i-pot',
      description: newProduct.description || '',
      descriptionBn: newProduct.descriptionBn || '',
    };

    addProduct(productToSave);
    setShowAddModal(false);
    // Reset
    setNewProduct({
      name: '',
      nameBn: '',
      category: 'kitchen',
      price: 1500,
      wholesalePrice: 1100,
      minWholesaleQty: 10,
      stock: 50,
      minStockAlert: 10,
      hsn: '7323',
      gstRate: 18,
      imageIcon: 'i-pot',
      description: '',
      descriptionBn: '',
    });
  };

  const lowStockCount = products.filter((p) => p.stock <= p.minStockAlert).length;
  const totalStockUnits = products.reduce((acc, p) => acc + p.stock, 0);

  return (
    <div className="p-6 sm:p-8 space-y-6 max-w-7xl mx-auto">
      {invMsg && <p role="status" className="p-3 rounded border border-[#CBCFB9] bg-white text-sm">{invMsg}</p>}{/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#CBCFB9]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black font-heading text-[#0F1913]">
            Inventory
          </h1>
          <p className="text-xs text-[#565F52] mt-0.5">
            Stock levels, low-stock alerts and adjustments. Every save is confirmed on the server and written to the audit trail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { setAdjProd(products[0] || null); setAdjDelta(''); setAdjAlert(''); setAdjReason(''); setAdjOpen(true); }}
            className="inline-flex items-center gap-2 border border-[#CBCFB9] bg-white text-[#0F1913] px-4 py-2 rounded text-xs font-semibold min-h-[40px]"
          >
            Adjust stock
          </button>
          <button
            type="button"
            onClick={() => { setBulkMsg(''); setBulkOpen(true); }}
            className="inline-flex items-center gap-2 border border-[#CBCFB9] bg-white text-[#0F1913] px-4 py-2 rounded text-xs font-semibold min-h-[40px]"
          >
            Bulk edit ({Object.keys(sel).filter(k => sel[k]).length})
          </button>
          <span className="text-[11px] text-[#565F52] max-w-[260px]">
            New products are added in the Product Listing tab (photos, HSN, GST). This tab edits stock, price and MRP.
          </span>
        </div>
      </div>

      {/* Boss 25 Dec 4:12 PM: inventory cost summary - supplier cost price x stock */}
      <div className="bg-white p-4 sm:p-5 rounded-lg border border-[#CBCFB9] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#565F52]">Inventory cost and stock value</span>
          <button
            type="button"
            onClick={() => void loadCost(true)}
            disabled={costBusy}
            className="inline-flex items-center gap-2 border border-[#CBCFB9] bg-white text-[#0F1913] px-3 py-1.5 rounded text-[11px] font-semibold disabled:opacity-60"
          >
            {costBusy ? 'Reading…' : 'Recalculate'}
          </button>
        </div>
        {costErr && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">{costErr}</p>}
        {costSum ? (
          <>
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="rounded border border-[#CBCFB9] bg-[#FBFAF5] p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#565F52]">Total inventory cost</div>
                <div className="text-lg font-black text-[#0F1913]">{inr(costSum.totals.inventoryCost)}</div>
                <div className="text-[11px] text-[#565F52]">{costSum.counts.costKnown} in-stock SKUs with a cost price</div>
              </div>
              <div className="rounded border border-[#CBCFB9] bg-[#FBFAF5] p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#565F52]">Selling value of that stock</div>
                <div className="text-lg font-black text-[#0F1913]">{inr(costSum.totals.sellingValueCostKnown)}</div>
                <div className="text-[11px] text-[#565F52]">Same SKUs, current selling price x stock</div>
              </div>
              <div className="rounded border border-[#CBCFB9] bg-[#FBFAF5] p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#565F52]">Potential profit</div>
                <div className="text-lg font-black text-[#3C6656]">{inr(costSum.totals.potentialProfit)}</div>
                <div className="text-[11px] text-[#565F52]">Selling value minus cost, known-cost SKUs only</div>
              </div>
              <div className="rounded border border-[#CBCFB9] bg-[#FBFAF5] p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#565F52]">Selling value, all stock</div>
                <div className="text-lg font-black text-[#0F1913]">{inr(costSum.totals.sellingValueAll)}</div>
                <div className="text-[11px] text-[#565F52]">{costSum.counts.unitsInStock.toLocaleString('en-IN')} units in {costSum.counts.inStock} SKUs</div>
              </div>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-[#565F52]">
              <span><strong className="text-[#0F1913]">{costSum.counts.inStock}</strong> in stock</span>
              <span><strong className="text-[#0F1913]">{costSum.counts.zeroStock}</strong> at zero stock</span>
              <span className="text-amber-800"><strong>{costSum.counts.costUnknown}</strong> in-stock SKUs have no cost price ({costSum.counts.unitsCostUnknown.toLocaleString('en-IN')} units) - left out of the cost total, not counted as zero</span>
              <span><strong className="text-[#0F1913]">{costSum.counts.products.toLocaleString('en-IN')}</strong> products checked</span>
            </div>
            <p className="text-[11px] text-[#565F52]">{costSum.basis.cost} Read {new Date(costSum.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}.</p>
          </>
        ) : (!costErr && <p className="text-xs text-[#565F52]">Reading inventory cost…</p>)}
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-lg border border-[#CBCFB9] flex items-center gap-3">
          <div className="p-3 rounded-md bg-[#3C6656]/10 text-[#3C6656]">
            <Boxes className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] text-[#565F52] uppercase font-semibold">Total Stock Units</span>
            <div className="text-xl font-black text-[#0F1913]">{totalStockUnits} Units</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-lg border border-[#CBCFB9] flex items-center gap-3">
          <div className="p-3 rounded-md bg-amber-100 text-amber-800">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] text-[#565F52] uppercase font-semibold">Low Stock Threshold Alerts</span>
            <div className="text-xl font-black text-amber-800">{lowStockCount} Products Need Restock</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-lg border border-[#CBCFB9] flex items-center gap-3">
          <div className="p-3 rounded-md bg-purple-100 text-purple-800">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] text-[#565F52] uppercase font-semibold">Total Catalog SKUs</span>
            <div className="text-xl font-black text-[#0F1913]">{products.length} Active SKUs</div>
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between bg-white p-3.5 rounded-lg border border-[#CBCFB9]">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-[#565F52] absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search SKU, Product Name or HSN..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPage(0); }}
            className="w-full text-xs bg-[#FBFAF5] border border-[#CBCFB9] rounded pl-9 pr-3 py-2 text-[#0F1913] focus:outline-none focus:border-[#A87C1F]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto">
          {['all', 'kitchen', 'sports', 'wholesale', 'industrial'].map((cat) => (
            <button
              key={cat}
              onClick={() => { setCategoryFilter(cat); setPage(0); }}
              className={`text-xs px-3 py-1.5 rounded font-semibold whitespace-nowrap capitalize transition-colors ${
                categoryFilter === cat
                  ? 'bg-[#182620] text-white'
                  : 'bg-[#FBFAF5] text-[#565F52] border border-[#CBCFB9] hover:bg-[#E4E8D9]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white rounded-lg border border-[#CBCFB9] overflow-hidden shadow-xs">
        <div className="inv-table-scroll overflow-x-auto">
          <table className="inv-table w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#EEF0E7] text-[#0F1913] font-heading font-bold uppercase text-[11px] border-b border-[#CBCFB9]">
                <th className="p-3 w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all rows on this page"
                    checked={pageProducts.length > 0 && pageProducts.every(p => sel[p.id])}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setSel(prev => { const n = { ...prev }; pageProducts.forEach(p => { if (on) n[p.id] = true; else delete n[p.id]; }); return n; });
                    }}
                  />
                </th>
                <th className="p-3">SKU & Item Details</th>
                <th className="p-3">Category</th>
                <th className="p-3">HSN & GST %</th>
                <th className="p-3">Retail Price</th>
                <th className="p-3">Wholesale Price (B2B)</th>
                <th className="p-3">Available Stock</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Quick Stock Adjustment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CBCFB9]/40">
              {pageProducts.map((prod) => {
                const sv = stockView[prod.id];
                const shownStock = sv ? sv.stock : prod.stock;
                const shownAlert = sv ? sv.minStockAlert : prod.minStockAlert;
                const isLow = shownStock <= shownAlert;
                return (
                  <tr key={prod.id} className="hover:bg-[#FBFAF5] transition-colors">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        aria-label={'Select ' + prod.name}
                        checked={!!sel[prod.id]}
                        onChange={(e) => setSel(prev => ({ ...prev, [prod.id]: e.target.checked }))}
                      />
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded bg-[#E4E8D9] flex items-center justify-center text-[#3C6656] shrink-0 border border-[#CBCFB9]">
                          <ProductIcon name={prod.imageIcon} className="w-6 h-6 text-[#3C6656]" />
                        </div>
                        <div>
                          <span className="font-mono text-[11px] font-bold text-[#A87C1F] block">
                            {prod.sku}
                          </span>
                          <span className="font-bold text-[#0F1913] block">{prod.name}</span>
                          <span className="text-[10px] text-[#565F52]">{prod.nameBn}</span>
                        </div>
                      </div>
                    </td>

                    <td className="p-3 font-medium uppercase text-[10px] text-[#565F52]">
                      {prod.category}
                    </td>

                    <td className="p-3 font-mono">
                      <span className="block text-[#0F1913] font-semibold">{prod.hsn}</span>
                      <span className="text-[10px] text-[#3C6656] font-sans">GST {prod.gstRate}%</span>
                    </td>

                    <td className="p-3 font-bold text-[#0F1913]">
                      <div className="space-y-1">
                        <label className="flex items-center gap-1 text-[10px] text-[#565F52] font-sans">Price ₹
                          <input
                            type="number" min={1} inputMode="numeric"
                            value={draftOf(prod).price}
                            disabled={actBusy || prod.stockManaged === false}
                            onChange={(e) => setDraftField(prod.id, 'price', e.target.value)}
                            className="w-20 border border-[#CBCFB9] rounded px-1.5 py-1 bg-white font-bold text-[#0F1913] min-h-[32px]"
                            title="Selling price - store par yahi dikhta hai"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[10px] text-[#565F52] font-sans">MRP ₹
                          <input
                            type="number" min={0} inputMode="numeric"
                            value={draftOf(prod).mrp}
                            disabled={actBusy || prod.stockManaged === false}
                            onChange={(e) => setDraftField(prod.id, 'mrp', e.target.value)}
                            className="w-20 border border-[#CBCFB9] rounded px-1.5 py-1 bg-white min-h-[32px]"
                            title="MRP - selling price ise se zyada nahi ho sakti"
                          />
                        </label>
                      </div>
                    </td>

                    <td className="p-3">
                      <span className="font-bold text-[#A87C1F] block">
                        {formatPrice(prod.wholesalePrice)}
                      </span>
                      <span className="text-[10px] text-[#565F52]">
                        Min Qty: {prod.minWholesaleQty}
                      </span>
                    </td>

                    <td className="p-3">
                      <div className="flex items-center gap-1">
                        <input
                          type="number" min={0} inputMode="numeric"
                          value={draftOf(prod).stock}
                          disabled={actBusy || prod.stockManaged === false}
                          onChange={(e) => setDraftField(prod.id, 'stock', e.target.value)}
                          className="w-20 border border-[#CBCFB9] rounded px-1.5 py-1 bg-white font-mono font-bold text-[#0F1913] min-h-[32px]"
                          title="Stock quantity - type karke Save dabayein"
                        />
                        <span className="text-[10px] text-[#565F52]">units</span>
                      </div>
                      <span className="text-[10px] text-[#565F52]">
                        Alert: &lt;{shownAlert}
                      </span>
                    </td>

                    <td className="p-3">
                      {isLow ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                          <AlertTriangle className="w-3 h-3" />
                          Low Stock
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-green-100 text-green-800 px-2 py-0.5 rounded">
                          <CheckCircle className="w-3 h-3" />
                          In Stock
                        </span>
                      )}
                    </td>

                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1 border border-[#CBCFB9] rounded bg-[#FBFAF5] p-0.5">
                        <button
                          onClick={() => void saveStock(prod, -1, 'Quick adjust: -1 unit from inventory list')}
                          disabled={actBusy || prod.stockManaged === false}
                          className="p-1 hover:bg-[#E4E8D9] rounded text-[#0F1913] disabled:opacity-40 min-w-[28px] min-h-[28px]"
                          title="Deduct 1 unit"
                        >
                          <Minus className="w-3 h-3" />
                        </button>

                        <button
                          disabled={actBusy || prod.stockManaged === false} onClick={() => void saveStock(prod, 10, 'Quick restock: +10 units from inventory list')}
                          className="px-2 py-0.5 text-[10px] font-bold bg-[#182620] text-white hover:bg-[#0F1913] rounded"
                          title="Restock +10 units"
                        >
                          +10
                        </button>

                        <button
                          disabled={actBusy || prod.stockManaged === false} onClick={() => void saveStock(prod, 50, 'Quick restock: +50 units from inventory list')}
                          className="px-2 py-0.5 text-[10px] font-bold bg-[#CC9A2E] text-[#0F1913] hover:bg-[#A87C1F] hover:text-white rounded"
                          title="Bulk Pallet Restock +50 units"
                        >
                          +50
                        </button>

                        <button
                          type="button"
                          onClick={() => void saveFields(prod)}
                          disabled={actBusy || prod.stockManaged === false}
                          className={'px-2 py-1 text-[10px] font-bold text-white rounded disabled:opacity-40 min-h-[28px] ' + (rowSaved === prod.id ? 'bg-[#A87C1F] hover:bg-[#A87C1F]' : 'bg-[#3C6656] hover:bg-[#2f5344]')}
                          title="Save stock, price and MRP for this row"
                        >
                          {rowSaved === prod.id ? 'Saved' : 'Save'}
                        </button>
                        <RowActions
                          onEdit={() => setEditProd(prod)}
                          onDelete={() => setDelProd(prod)}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 items-center justify-between border-t border-[#CBCFB9] px-3 py-2 bg-[#FBFAF5]">
          <p className="text-[11px] text-[#565F52]">
            {filteredProducts.length === 0
              ? 'No products match this search.'
              : 'Showing ' + (currentPage * PAGE_SIZE + 1) + '-' + (currentPage * PAGE_SIZE + pageProducts.length) + ' of ' + filteredProducts.length + ' products. Page ' + (currentPage + 1) + ' of ' + pageCount + '.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(Math.max(0, currentPage - 1))}
              disabled={currentPage === 0}
              className="text-xs px-3 py-1.5 rounded border border-[#CBCFB9] bg-white font-semibold text-[#182620] disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => setPage(Math.min(pageCount - 1, currentPage + 1))}
              disabled={currentPage >= pageCount - 1}
              className="text-xs px-3 py-1.5 rounded border border-[#CBCFB9] bg-white font-semibold text-[#182620] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Add Product Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn overflow-y-auto">
          <div className="bg-white border border-[#CBCFB9] rounded-lg max-w-xl w-full p-6 shadow-2xl space-y-4 my-6">
            <div className="flex justify-between items-center pb-3 border-b border-[#CBCFB9]">
              <h3 className="font-heading font-bold text-base text-[#0F1913]">
                Add New Product to Inventory
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1 hover:bg-[#E4E8D9] rounded text-[#565F52]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">Name (English) *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Stainless Steel Pressure Cooker 5L"
                    value={newProduct.name}
                    onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">Name (Bengali) *</label>
                  <input
                    type="text"
                    required
                    placeholder="যেমন: স্টেইনলেস স্টিল প্রেসার কুকার ৫ লিটার"
                    value={newProduct.nameBn}
                    onChange={(e) => setNewProduct({ ...newProduct, nameBn: e.target.value })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">Category</label>
                  <select
                    value={newProduct.category}
                    onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value as any })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  >
                    <option value="kitchen">Kitchen & Cookware</option>
                    <option value="sports">Sports & Fitness</option>
                    <option value="wholesale">Wholesale B2B</option>
                    <option value="industrial">Industrial Tools</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">HSN Code</label>
                  <input
                    type="text"
                    required
                    value={newProduct.hsn}
                    onChange={(e) => setNewProduct({ ...newProduct, hsn: e.target.value })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">GST Rate %</label>
                  <select
                    value={newProduct.gstRate}
                    onChange={(e) => setNewProduct({ ...newProduct, gstRate: Number(e.target.value) })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  >
                    <option value={5}>5%</option>
                    <option value={12}>12%</option>
                    <option value={18}>18% (Standard)</option>
                    <option value={28}>28%</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">Retail Price (₹)</label>
                  <input
                    type="number"
                    required
                    value={newProduct.price}
                    onChange={(e) => setNewProduct({ ...newProduct, price: Number(e.target.value) })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">Wholesale Price (₹)</label>
                  <input
                    type="number"
                    required
                    value={newProduct.wholesalePrice}
                    onChange={(e) => setNewProduct({ ...newProduct, wholesalePrice: Number(e.target.value) })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">Min Wholesale Qty</label>
                  <input
                    type="number"
                    required
                    value={newProduct.minWholesaleQty}
                    onChange={(e) => setNewProduct({ ...newProduct, minWholesaleQty: Number(e.target.value) })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">Weight per Unit (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={newProduct.weightKg}
                    onChange={(e) => setNewProduct({ ...newProduct, weightKg: Number(e.target.value) })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">Initial Stock Units</label>
                  <input
                    type="number"
                    required
                    value={newProduct.stock}
                    onChange={(e) => setNewProduct({ ...newProduct, stock: Number(e.target.value) })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#0F1913] mb-1">Min Stock Alert Threshold</label>
                  <input
                    type="number"
                    required
                    value={newProduct.minStockAlert}
                    onChange={(e) => setNewProduct({ ...newProduct, minStockAlert: Number(e.target.value) })}
                    className="w-full bg-[#FBFAF5] border border-[#CBCFB9] rounded p-2 text-[#0F1913]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#CBCFB9] flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-[#E4E8D9] text-[#0F1913] rounded font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary px-5 py-2 bg-[#0F1913] text-white rounded font-bold hover:bg-[#182620]"
                >
                  Save Product to Inventory
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {bulkOpen && (
        <div className="fixed inset-0 bg-black/50 z-[100] p-4 flex items-center justify-center">
          <div role="dialog" aria-modal="true" aria-label="Bulk edit" className="bg-white max-w-md w-full rounded-xl p-6 space-y-4">
            <h3 className="text-xl font-bold text-[#0F1913]">Bulk edit</h3>
            <p className="text-sm">Selected: {Object.keys(sel).filter(k => sel[k]).length} product(s). Har product par alag se server save hota hai; jo fail hua wo list me dikhega.</p>
            <label className="block text-sm">Field
              <select className="biz-input mt-1 w-full" value={bulkField} onChange={e => setBulkField(e.target.value as any)}>
                <option value="price">Selling price (Rs)</option>
                <option value="mrp">MRP (Rs)</option>
                <option value="stock">Stock quantity</option>
              </select>
            </label>
            <label className="block text-sm">New value
              <input className="biz-input mt-1 w-full" inputMode="numeric" value={bulkValue} onChange={e => setBulkValue(e.target.value.replace(/[^0-9]/g, ''))} placeholder="e.g. 499" />
            </label>
            {bulkMsg && <p role="status" className="text-xs break-words">{bulkMsg}</p>}
            <div className="flex flex-wrap gap-3 justify-end">
              <button type="button" onClick={() => setBulkOpen(false)} disabled={actBusy} className="border border-[#CBCFB9] rounded-lg px-4 py-3 min-h-[44px] font-semibold">Cancel</button>
              <button type="button" onClick={() => void applyBulk()} disabled={actBusy || bulkValue === ''} className="bg-[#0F1913] text-white rounded-lg px-4 py-3 min-h-[44px] font-semibold disabled:opacity-50">{actBusy ? 'Saving...' : 'Apply to selected'}</button>
            </div>
          </div>
        </div>
      )}
      {adjOpen && (
        <div className="fixed inset-0 bg-black/50 z-[100] p-4 flex items-center justify-center">
          <div role="dialog" aria-modal="true" aria-label="Adjust stock" className="bg-white max-w-md w-full rounded-xl p-6 space-y-4">
            <h3 className="text-xl font-bold text-[#0F1913]">Adjust stock</h3>
            <label className="block text-sm">Product
              <select className="biz-input mt-1 w-full" value={adjProd ? adjProd.id : ''} onChange={e => { const p = products.find(x => x.id === e.target.value) || null; setAdjProd(p); setAdjDelta(''); setAdjAlert(p ? String(p.minStockAlert) : ''); }}>
                <option value="">Select a product</option>
                {products.slice(0, 400).map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
              </select>
            </label>
            <label className="block text-sm">Stock change (use minus to reduce)
              <input className="biz-input mt-1 w-full" inputMode="numeric" value={adjDelta} onChange={e => setAdjDelta(e.target.value.replace(/[^0-9-]/g, ''))} placeholder="e.g. 10 or -3" />
            </label>
            <label className="block text-sm">Low-stock alert (units)
              <input className="biz-input mt-1 w-full" inputMode="numeric" value={adjAlert} onChange={e => setAdjAlert(e.target.value.replace(/[^0-9]/g, ''))} placeholder={adjProd ? String(adjProd.minStockAlert) : '10'} />
            </label>
            <label className="block text-sm">Reason (saved in the audit trail)
              <input className="biz-input mt-1 w-full" value={adjReason} onChange={e => setAdjReason(e.target.value)} placeholder="e.g. Supplier delivery received" />
            </label>
            <div className="flex flex-wrap gap-3 justify-end">
              <button type="button" onClick={() => setAdjOpen(false)} disabled={actBusy} className="border border-[#CBCFB9] rounded-lg px-4 py-3 min-h-[44px] font-semibold">Cancel</button>
              <button
                type="button"
                disabled={actBusy || !adjProd || (adjDelta === '' && adjAlert === '') || adjReason.trim().length < 3}
                onClick={() => {
                  const p = adjProd; if (!p) return;
                  const delta = adjDelta === '' ? 0 : Number(adjDelta);
                  const alertVal = adjAlert === '' ? null : Number(adjAlert);
                  void (async () => {
                    if (delta !== 0) await saveStock(p, delta, adjReason.trim());
                    if (alertVal !== null && Number.isInteger(alertVal) && alertVal !== p.minStockAlert) await saveAlert(p, alertVal);
                    setAdjOpen(false);
                  })();
                }}
                className="bg-[#0F1913] text-white rounded-lg px-4 py-3 min-h-[44px] font-semibold disabled:opacity-50"
              >
                {actBusy ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
      {delProd && (
        <ConfirmDialog
          open
          title={`Delete "${delProd.name}"?`}
          message={
            <>
              <p>This cannot be undone from here. The product is removed from udecs.store and from this list.</p>
              <p className="text-xs">SKU: {delProd.sku}</p>
            </>
          }
          busy={actBusy}
          onCancel={() => setDelProd(null)}
          onConfirm={() => void doArchive(delProd)}
        />
      )}
      {editProd && (
        <ProductEditDialog
          product={editProd}
          onClose={() => setEditProd(null)}
          onSaved={() => { setActMsg('Product saved.'); setEditProd(null); }}
        />
      )}
      {actMsg && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:w-96 z-[110] rounded-lg bg-[#0F1913] text-white p-3 text-sm">
          {actMsg}
        </div>
      )}
    </div>
  );
};
