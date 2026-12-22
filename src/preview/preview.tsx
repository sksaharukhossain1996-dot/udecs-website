import React from 'react';
import ReactDOM from 'react-dom/client';
import '../index.css';
import '../store-premium.css';
import '../customer-surfaces-brand.css';
import '../storefront-ads.css';
import '../business/business.css';
import '../components/admin/classic-elite.css';
import { StoreContext } from '../context/StoreContext';
import { AdminSidebar } from '../components/admin/AdminSidebar';
import { AdminOverview } from '../components/admin/AdminOverview';
import { AdminInventory } from '../components/admin/AdminInventory';
import { AdminOrders } from '../components/admin/AdminOrders';
import { AdminSettings } from '../components/admin/AdminSettings';
import { AdminControlPanel } from '../components/admin/AdminControlPanel';
import { AdminProductListings } from '../components/admin/AdminProductListings';
import { AdminExportDesk } from '../components/admin/AdminExportDesk';
import { AdminWorkDesk } from '../components/admin/AdminWorkDesk';
import { Footer } from '../components/store/Footer';

const now = new Date().toISOString();
const products: any[] = [
  { id: 'p1', name: 'Official Match Football FIFA Standard (Size-5)', sku: 'SP-233', category: 'sports', price: 980, wholesalePrice: 870, minWholesaleQty: 12, stock: 24, minStockAlert: 5, stockManaged: true, gstRate: 18, gstExtra: false, hsn: '9506', supplier: 'rajkot', imageUrl: '', rating: 4.5, reviewsCount: 12, featured: false, hidden: false, createdAt: now },
  { id: 'p2', name: 'Rechargeable Juice Blender Bottle', sku: '0131', category: 'kitchen', price: 749, wholesalePrice: 640, minWholesaleQty: 12, stock: 8, minStockAlert: 10, stockManaged: true, gstRate: 18, gstExtra: false, hsn: '8509', supplier: 'rajkot', imageUrl: '', rating: 4.2, reviewsCount: 31, featured: true, hidden: false, createdAt: now },
  { id: 'p3', name: '4-Stage Knife Sharpener', sku: '12221', category: 'kitchen', price: 399, wholesalePrice: 330, minWholesaleQty: 24, stock: 0, minStockAlert: 6, stockManaged: true, gstRate: 18, gstExtra: false, hsn: '8205', supplier: 'rajkot', imageUrl: '', rating: 4.0, reviewsCount: 8, featured: false, hidden: false, createdAt: now },
];
const orders: any[] = [
  { id: 'UDECS-1042', totalAmount: 980, grandTotal: 980, customerName: 'Ramesh K.', customerPhone: '9831000001', items: [{ product: products[0], quantity: 1, isWholesale: false }], total: 980, subtotal: 980, gst: 0, shipping: 0, paymentMethod: 'payu', paymentStatus: 'paid', orderStatus: 'Shipped', createdAt: now, updatedAt: now, address: 'Kolkata' },
  { id: 'UDECS-1041', totalAmount: 1498, grandTotal: 1498, customerName: 'Priya S.', customerPhone: '9831000002', items: [{ product: products[1], quantity: 2, isWholesale: false }], total: 1498, subtotal: 1498, gst: 0, shipping: 0, paymentMethod: 'cod', paymentStatus: 'pending', orderStatus: 'Pending', createdAt: now, updatedAt: now, address: 'Howrah' },
  { id: 'UDECS-1040', totalAmount: 1197, grandTotal: 1197, customerName: 'Amit D.', customerPhone: '9831000003', items: [{ product: products[2], quantity: 3, isWholesale: true }], total: 1197, subtotal: 1197, gst: 0, shipping: 0, paymentMethod: 'payu', paymentStatus: 'paid', orderStatus: 'Delivered', createdAt: now, updatedAt: now, address: 'Durgapur' },
];
const noop = () => {};
const fake: any = {
  company: { name: 'UDECS Commerce Solutions', legalName: 'SK SAHARUK HOSSAIN', domain: 'udecs.store', whatsapp: '+91 9845485437', emailGmail: 'udecs.store@gmail.com', emailOutlook: '', gstin: '19AODPH1519N1ZS', iec: 'AODPH1519N', state: 'West Bengal', stateCode: '19', address: 'Kolkata, West Bengal', socials: { facebook: '', instagram: '' }, socialLinks: { facebook: '', instagram: '' } },
  siteContent: {}, updateCompany: noop, updateSiteContent: noop,
  requestFullProducts: noop, loadProductsOnce: async () => {},
  language: 'en', setLanguage: noop, currency: 'INR', setCurrency: noop,
  userRole: 'owner', setUserRole: noop, currentUser: { name: 'Owner', email: 'owner@udecs.store', role: 'owner' },
  login: () => true, logout: noop, isFirebaseConnected: true,
  catalogStatus: 'ready', catalogIndex: [], catalogError: '', catalogTotal: products.length,
  products, cart: [], orders,
  employees: [{ id: 'e1', name: 'Rita Das', role: 'Packer', phone: '9831000010', salary: 14000, joinDate: now, status: 'active' }],
  attendance: [], salarySlips: [], notifications: [],
  auditLogs: [
    { id: 'a1', timestamp: now, user: 'Owner', role: 'owner', action: 'WHATSAPP_REPLY_LANGUAGE_UPDATED', module: 'WHATSAPP_AUTOMATION', details: 'Customer reply language set to en' },
    { id: 'a2', timestamp: now, user: 'Owner', role: 'owner', action: 'ORDER_SHIPPED', module: 'ORDERS', details: 'UDECS-1042 marked shipped' },
  ],
  tasks: [], collabTasks: [], collabDoc: { content: '', lastModified: now, updatedBy: 'Owner' },
  updateCollabDoc: noop, addCollabTask: noop, updateCollabTaskStatus: noop,
  payuConfig: { enabled: true, merchantKey: '', mode: 'live' }, isOffline: false, t: (k: any) => String(k),
  cartValidation: 'ready', refreshCart: async () => true, addToCart: noop, removeFromCart: noop, updateCartQty: noop, clearCart: noop, cartCount: 0, cartSubtotal: 0,
  addProduct: noop, updateProduct: noop, updateProductStock: noop, deleteProduct: noop,
  createOrder: () => ({}), updateOrderStatus: async () => {}, getOrderById: () => undefined,
  addEmployee: noop, recordAttendance: noop, markAttendance: noop, generateSalarySlip: () => ({}),
  addTask: noop, updateTaskStatus: noop, addTaskComment: noop, logAction: noop, addAuditLog: noop,
  sendManualNotification: noop, sendNotification: noop, updatePayUConfig: noop,
  formatPrice: (n: number) => 'Rs ' + Number(n || 0).toLocaleString('en-IN'),
  whatsappConfig: { gatewayStatus: 'connected', phoneNumber: '', templates: {}, totalDispatchedCount: 0 },
  updateWhatsAppConfig: noop,
};

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="pv-block" data-pv={title.replace(/\s+/g, '-').toLowerCase()}>
      <h3 className="pv-block-title">{title}</h3>
      {children}
    </section>
  );
}

function Preview() {
  return (
    <StoreContext.Provider value={fake}>
      <div className="pv-wrap premium-admin"><div className="classic-win">
        <Block title="Control Panel">
          <AdminControlPanel onOpenTab={noop} />
        </Block>
        <Block title="Sidebar and navigation">
          <div className="pv-sidebar-host classic-shell"><AdminSidebar currentTab="overview" onSelectTab={noop} onExitAdmin={noop} onCloseMenu={noop} /></div>
        </Block>
        <Block title="Dashboard cards"><AdminOverview onNavigate={noop} /></Block>
        <Block title="Orders table"><AdminOrders /></Block>
        <Block title="Products and stock form"><AdminInventory /></Block>
        <Block title="Product listing form"><AdminProductListings /></Block>
        <Block title="Business profile with IEC"><AdminSettings /></Block>
        <Block title="Export desk"><AdminExportDesk /></Block>
        <Block title="Work desk"><AdminWorkDesk /></Block>
        <Block title="Storefront footer with IEC"><Footer /></Block>
      </div></div>
    </StoreContext.Provider>
  );
}
ReactDOM.createRoot(document.getElementById('preview-root')!).render(<Preview />);
