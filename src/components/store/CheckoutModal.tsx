import {PhoneField,phoneValid} from '../../customer-app/PhoneField';
import {OrderWhatsAppPreferences} from './OrderWhatsAppPreferences';
import {readProductsByIds} from '../../firebase/catalogIndex';
import {wholesaleAvailability} from '../../lib/wholesale';
import { customerProductText, customerProductTitle } from '../../lib/wholesale';
import { wholesaleMinimumQty, normalizeWholesaleQty } from '../../lib/wholesale';
import React, { useState, useEffect, useRef } from 'react';
import {getCustomerContact} from '../../customer-stage/customerService';
import {toCheckoutAddresses} from '../../customer-stage/customerAddresses';
import {customerAuth,customerSignIn,watchCustomerIdentity} from '../../customer-stage/customerIdentity';
import {customerOrderClient} from '../../customer-stage/orderRuntime';
import {retryKey, type OrderRequest} from '../../customer-stage/order-client';
import {isVerifiedGoogleCustomer} from '../../customer-stage/customerOrderIdentity';
import { useStore } from '../../context/StoreContext';
import { CartItem, Order, OrderItem, PaymentMethod } from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { InvoiceDownloadButton } from '../../invoice/InvoiceDownloadButton';
import {
  X,
  CheckCircle,
  CreditCard,
  Truck,
  ShieldCheck,
  FileText,
  Printer,
  Smartphone,
  Building,
  Lock,
  MessageSquare,
  ExternalLink,
} from 'lucide-react';
import { generateWhatsAppLink, buildOrderPlacedMessage } from '../../services/whatsappService';
import { checkDeliveryAddress, isAppCheckout } from '../../lib/serviceability';

// ---- Delivery rate card: iThink Logistics (Xpressbees Surface) from origin 721152 (Panskura, WB)
// Card captured from the owner's iThink panel on 28 Sep 2026; +7.5% fuel surcharge; COD extra.
type DeliveryZone = 'A' | 'B' | 'C' | 'D' | 'E';
const RATE_FWD_05KG: Record<DeliveryZone, number> = { A: 50.17, B: 57.13, C: 62.35, D: 67.57, E: 105.85 };
const RATE_FWD_2KG: Record<DeliveryZone, number> = { A: 82.65, B: 97.15, C: 111.65, D: 126.15, E: 146.45 };
const RATE_ADDL_KG: Record<DeliveryZone, number> = { A: 23.20, B: 30.45, C: 37.70, D: 42.05, E: 47.85 };
const FUEL_SURCHARGE_PCT = 0.075;
const COD_FLAT_FEE = 32;
const COD_PERCENT_FEE = 0.0175;

const zoneForPincode = (pincode: string): DeliveryZone => {
  const pin = (pincode || '').trim();
  if (!/^\d{6}$/.test(pin)) return 'D';
  const p3 = parseInt(pin.slice(0, 3), 10);
  const p2 = parseInt(pin.slice(0, 2), 10);
  if (pin.startsWith('721')) return 'A';
  if (p3 >= 700 && p3 <= 743) return 'B';
  if (p3 === 744 || p2 === 78 || p2 === 79 || p2 === 18 || p2 === 19) return 'E';
  if ([110, 400, 411, 560, 600, 500, 380].indexOf(p3) !== -1) return 'C';
  if (p3 >= 750 && p3 <= 770) return 'C';
  if (p2 >= 80 && p2 <= 85) return 'C';
  return 'D';
};

const ZONE_LABELS: Record<DeliveryZone, string> = {
  A: 'Local', B: 'West Bengal', C: 'Metro / Nearby', D: 'Rest of India', E: 'Remote',
};

const deliveryCharge = (pincode: string, items: { product: any; quantity: number }[], isCod: boolean, orderSubtotal: number) => {
  const zone = zoneForPincode(pincode);
  const rawWeight = items.reduce((w, item) => w + (item.product.weightKg || 0.5) * item.quantity, 0);
  const weightKg = Math.max(0.5, Math.round(rawWeight * 10) / 10); // 0.5 kg per unit default
  const fee = orderSubtotal >= 1000 && !isCod ? 0 : isCod ? 95 : 35;
  return { zone, weightKg, fee };
};

const UPI_ID = 'unickdigitaleqr.payu@indus'; // Official PayU QR selected by owner, 11 Nov 2026.
const UPI_PAYEE_NAME = 'UNICK DIGITAL';
const PAYU_MERCHANT_QR_IMAGE = '/1-payu-official-merchant-qr.png';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  directItem?: { product: any; quantity: number; isWholesale: boolean } | null;
  onOrderSuccess: (order: Order) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  directItem,
  onOrderSuccess,
}) => {
  const {
    cart,
    refreshCart,
    cartValidation,
    company,
    clearCart,
    currency,
    formatPrice,
    language,
    whatsappConfig,
  } = useStore();

  // Cart revalidated cleanly against the live catalogue: an old failure message no longer
  // describes this cart, so clear it instead of leaving a stale red line on screen.
  React.useEffect(()=>{ if(cartValidation==='ready') setOrderError(''); },[cartValidation]);
  const [checkedDirect,setCheckedDirect]=useState<typeof directItem>(null);
  const [catalogReady,setCatalogReady]=useState(false);
  useEffect(()=>{let active=true;setCheckedDirect(null);setCatalogReady(false);if(!isOpen)return; (async()=>{if(directItem){const p=(await readProductsByIds([directItem.product.id]))[0];if(!p||!wholesaleAvailability(p))throw Error("Item unavailable");if(active)setCheckedDirect({...directItem,product:p});}else if(!await refreshCart())throw Error("Catalog unavailable");if(active)setCatalogReady(true);})().catch(()=>{if(active)setCatalogReady(false)});return()=>{active=false}},[isOpen,directItem]);
  const currentDirect=checkedDirect||directItem;
  const checkoutItems = currentDirect
    ? [
        {
          product: currentDirect.product,
          quantity: currentDirect.quantity,
          isWholesale: currentDirect.isWholesale,
        },
      ]
    : cart;

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    city: window.location.pathname.endsWith('/customer-app.html') ? '' : 'Kolkata',
    state: window.location.pathname.endsWith('/customer-app.html') ? '' : 'West Bengal',
    pincode: window.location.pathname.endsWith('/customer-app.html') ? '' : '700091',
    gstin: '',
  });

  const [customer,setCustomer]=useState(customerAuth.currentUser);
  const [identityReady,setIdentityReady]=useState(false);
  const [loginBusy,setLoginBusy]=useState(false);
  const [loginError,setLoginError]=useState('');
  const [registrationReady,setRegistrationReady]=useState(false);
  const [registrationChecked,setRegistrationChecked]=useState(false);
  useEffect(()=>{let alive=true;setRegistrationReady(false);setRegistrationChecked(false);if(!isVerifiedGoogleCustomer(customer)){setRegistrationChecked(true);return;}getCustomerContact(customer!.uid).then(p=>{if(alive){setRegistrationReady(!!p);setRegistrationChecked(true);if(p){if(p.extra&&['payu','upi','cod'].includes(p.extra.payPref))setPaymentMethod(p.extra.payPref as PaymentMethod);const sv=toCheckoutAddresses(p.address,p.name,p.phone);if(sv.length){setSavedAddrs(sv);applySaved(sv[0]);}else setFormData(old=>({...old,name:p.name,phone:p.phone,address:p.address}));}}}).catch(()=>{if(alive){setRegistrationChecked(true);setLoginError('Customer registration could not be checked. Review your customer details before ordering.')}});return()=>{alive=false}},[customer?.uid,isOpen]);
  const attempt=React.useRef<{uid:string;input:OrderRequest;key:string}|null>(null);
  const requestBusy=React.useRef(false);
  const [orderError,setOrderError]=useState('');
  const [wasRecovered,setWasRecovered]=useState(false);
  const [recoverOnLoad,setRecoverOnLoad]=useState(false);
  useEffect(()=>{if(!isOpen){attempt.current=null;return;}if(customer?.uid){setRecoverOnLoad(!!localStorage.getItem('udecs-order-retry-'+customer.uid));}else{setRecoverOnLoad(false);attempt.current=null;}},[customer?.uid,isOpen]);
  const[savedAddrs,setSavedAddrs]=useState<any[]>([]);
  const applySaved=(a:any)=>setFormData(old=>({...old,name:a.name||old.name,phone:a.phone||old.phone,address:[a.address,a.landmark].filter(Boolean).join(', '),city:a.city,state:a.state,pincode:a.pincode}));
  useEffect(()=>{if(!isOpen)return;try{const pr=JSON.parse(localStorage.getItem('udecs_app_profile')||'null');const list=pr&&Array.isArray(pr.addresses)?pr.addresses:[];setSavedAddrs(list);const d=list.find((a:any)=>a.isDefault)||list[0];if(d)applySaved(d);else if(pr&&(pr.name||pr.phone))setFormData(old=>({...old,name:old.name||pr.name||'',phone:old.phone||pr.phone||''}));}catch{}},[isOpen]);
  useEffect(()=>watchCustomerIdentity(user=>{setCustomer(user);setIdentityReady(true);setFormData(old=>({...old,email:isVerifiedGoogleCustomer(user)?user!.email!:''}));}),[]);
  const signInForOrder=async()=>{setLoginBusy(true);setLoginError('');try{await customerSignIn();}catch{setLoginError('Google sign-in did not finish. Please try again. No order was placed.');}finally{setLoginBusy(false);}};

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('payu');
  const [udecsPayUrl,setUdecsPayUrl]=useState('');
  const whatsappLanguage='en' as const;const setWhatsappLanguage=()=>{};
  const [whatsappUpdates,setWhatsappUpdates]=useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const gatewayRef=useRef<HTMLDivElement>(null);const [payuError,setPayuError]=useState('');const [payuBusy,setPayuBusy]=useState(false);const [payLinkBusy,setPayLinkBusy]=useState(false);const [payLinkError,setPayLinkError]=useState('');const [payPaid,setPayPaid]=useState(false);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<'details' | 'upi_pay' | 'payu_pay' | 'udecspay_pay' | 'complete'>('details');



  const gatewayVerification=checkoutItems.length===1&&(checkoutItems[0].product as any).gatewayVerification===true&&checkoutItems[0].product.id==='UDECS_OWNER_GATEWAY_50';
  useEffect(()=>{if(gatewayVerification)setPaymentMethod('payu');},[gatewayVerification]);
  const quoteShipping = checkoutItems.some(item => item.product.shippingMode === 'quote');
  const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  // Calculate totals & GST
  // Wholesale rate applies only when the product actually offers one (min qty above 1
  // and a real wholesale price). A 0/absent wholesale price must never become the unit price.
  const unitPriceOf = (item: { isWholesale?: boolean; quantity: number; product: any }) => {
    const wp = Number(item.product.wholesalePrice);
    const minQty = Number(item.product.minWholesaleQty);
    const applies = wp > 0 && (item.isWholesale === true || (minQty > 1 && item.quantity >= minQty));
    return applies ? wp : Number(item.product.price);
  };
  const subtotal = checkoutItems.reduce((sum, item) => sum + unitPriceOf(item) * item.quantity, 0);

  // Is Intrastate (West Bengal) or Interstate (Outside WB)
  const isWestBengal = formData.state.toLowerCase().includes('bengal');
  const taxableAmount = gatewayVerification?0:roundMoney(checkoutItems.reduce((sum, item) => {
    const price = unitPriceOf(item);
    return sum + (item.product.supplier==='rajkot'&&item.product.gstExtra ? price * item.quantity : roundMoney(price * item.quantity / (1 + (Number(item.product.gstRate)||0) / 100)));
  }, 0));
  const totalGst = gatewayVerification?0:roundMoney(checkoutItems.reduce((sum, item) => {
    const price = unitPriceOf(item);
    return sum + (item.product.supplier==='rajkot'&&item.product.gstExtra ? roundMoney(price * item.quantity * (Number(item.product.gstRate)||0) / 100) : price * item.quantity - roundMoney(price * item.quantity / (1 + (Number(item.product.gstRate)||0) / 100)));
  }, 0));
  const cgst = isWestBengal ? roundMoney(totalGst / 2) : 0;
  const sgst = isWestBengal ? roundMoney(totalGst - cgst) : 0;
  const igst = !isWestBengal ? totalGst : 0;
  const delivery = quoteShipping ? { zone: zoneForPincode(formData.pincode), weightKg: 0, fee: 0 } : deliveryCharge(formData.pincode, checkoutItems, paymentMethod === 'cod', subtotal);
  const shippingFee = gatewayVerification||(roundMoney(subtotal)>=1000&&paymentMethod!=='cod')?0:delivery.fee;
  const smallOrderDeliveryFee = 0;
  const shoppingCharge = gatewayVerification||quoteShipping?0:roundMoney(roundMoney(subtotal)*0.03);
  const totalAmount = gatewayVerification?50:roundMoney(taxableAmount + totalGst + shippingFee + smallOrderDeliveryFee + shoppingCharge);

  // Original issuer QR payload is preserved. It carries no amount or order reference.
  // Order status and confirmed total remain separate; scanning cannot mark paid.

  useEffect(()=>{if(checkoutStep!=='udecspay_pay'||!completedOrder||payPaid)return;let alive=true;let n=0;const tick=async()=>{try{const api=customerOrderClient();const r=await api.paymentStatus(completedOrder.id);const st=String((r&&(r.paymentStatus||(r.order&&r.order.paymentStatus)))||'').toLowerCase();if(alive&&st==='paid'){setPayPaid(true);setCompletedOrder(o=>o?({...o,paymentStatus:'paid'} as any):o);setCheckoutStep('complete');return}}catch{}if(alive&&++n<100)window.setTimeout(tick,6000)};const t=window.setTimeout(tick,6000);return()=>{alive=false;window.clearTimeout(t)}},[checkoutStep,completedOrder?.id,payPaid]);
  if (!isOpen) return null;

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const invalidBulkItem = checkoutItems.find(i => i.product.supplier === 'rajkot' && i.quantity !== normalizeWholesaleQty(i.product, i.quantity));
    if(!checkoutItems.length){setLoginError('No available products remain in this cart. Return to the catalog.');return;}
    if (!catalogReady || (!directItem&&cartValidation!=='ready')) {setLoginError('Current product prices and availability must be checked before ordering. Close and reopen checkout to retry.');return;}
    if (invalidBulkItem) { setLoginError(`Review ${invalidBulkItem.product.sku}: minimum ${wholesaleMinimumQty(invalidBulkItem.product)} pieces per product in full carton multiples. Update your cart before requesting a quote. No request was sent.`); return; }
    if(!quoteShipping&&checkoutItems.length>10){setLoginError("Each order can contain up to 10 different products. Remove extra products before continuing.");return;}
    if(!quoteShipping&&(!identityReady||!isVerifiedGoogleCustomer(customerAuth.currentUser))){setLoginError('Sign in with your verified email before placing an order. No order was placed.');return;}
    if(!quoteShipping&&!registrationReady){setLoginError('Complete your customer registration first. No order was placed.');return;}
    if(!quoteShipping&&formData.email!==customerAuth.currentUser?.email){setLoginError('Your signed-in account changed. Review your details before ordering.');return;}
    if(formData.phone&&!phoneValid(formData.phone)){alert('Enter a valid mobile number for the selected country.');return;}
    if (!formData.name || !formData.email || !formData.phone || !formData.address) {
      alert('Please fill in all mandatory billing and shipping fields.');
      return;
    }
    if (isAppCheckout(window.location.pathname)) {
      const check = checkDeliveryAddress({ name: formData.name, phone: formData.phone, address: formData.address, city: formData.city, state: formData.state, pincode: formData.pincode });
      if (!check.ok) { setLoginError(check.message); return; }
    }

    if (quoteShipping) {
      const lines = checkoutItems.map(item => {
        const price = unitPriceOf(item);
        return `${item.product.sku}: ${customerProductTitle(item.product, language)}, ${item.quantity} pcs, INR ${price}/piece, GST ${item.product.gstRate}% ${item.product.supplier==='rajkot'&&item.product.gstExtra ? 'extra' : 'included'}`;
      });
      const message = `Wholesale order request (not paid or confirmed)
${lines.join('\n')}
Goods + GST: INR ${totalAmount}. Shipping quote required before payment.
Name: ${formData.name}
Phone: ${formData.phone}
Email: ${formData.email}
Address: ${formData.address}, ${formData.city}, ${formData.state}, ${formData.pincode}
GSTIN: ${formData.gstin || 'not provided'}`;
      window.location.assign(generateWhatsAppLink(company.whatsapp, message));
      return;
    }
    if(gatewayVerification||paymentMethod==='payu'){void executeOrderPlacement('payu');}
    else if (paymentMethod === 'udecspay') {
      void executeOrderPlacement('udecspay');
    }
    else if (paymentMethod === 'upi') {
      // Place the order first (pending), then show the UPI QR with the order ref
      void executeOrderPlacement('upi');
    } else {
      void executeOrderPlacement('cod');
    }
  };

  const executeOrderPlacement = async (method: 'upi'|'cod'|'payu'|'udecspay') => {
    if(requestBusy.current)return;
    const user=customerAuth.currentUser;
    if(!isVerifiedGoogleCustomer(user)||formData.email!==user?.email){setLoginError('Sign in again and review your details. No order was placed.');return;}
    if(currency!=='INR'){setOrderError('Only INR checkout is supported. No request was sent.');return;}
    requestBusy.current=true;setIsProcessing(true);setOrderError('');
    try{
      const api=customerOrderClient(),reference=retryKey(user!.uid,localStorage);
      // Always recover the prior key first. Do not start a new key after uncertain saves.
      const recovered=await api.recover(reference.key);
      let saved;
      if(recovered.found)saved=recovered.order;
      else{
        if(attempt.current&&attempt.current.uid!==user!.uid)attempt.current=null;
        if(!attempt.current)attempt.current={uid:user!.uid,key:reference.key,input:{customerName:formData.name,customerPhone:formData.phone,shippingAddress:formData.address,city:formData.city,state:formData.state,pincode:formData.pincode,gstin:formData.gstin||undefined,currency:'INR',paymentMethod:method,whatsappLanguage,whatsappConsent:{accepted:!gatewayVerification&&whatsappUpdates,version:'udecs-order-whatsapp-v1'},expectedTotal:totalAmount,items:checkoutItems.map(i=>({productId:i.product.id,quantity:i.quantity,isWholesale:i.isWholesale}))}};
        const cr=await api.create(attempt.current.input,attempt.current.key);
        saved=cr.order;
        if(cr.payUrl)setUdecsPayUrl(String(cr.payUrl));
      }
      if(!udecsPayUrl&&saved.udecsPayUrl)setUdecsPayUrl(String(saved.udecsPayUrl));
      if(customerAuth.currentUser?.uid!==user!.uid)throw Error('Customer account changed. Sign in to the original account to recover the saved order.');
      reference.confirmed();attempt.current=null;setWasRecovered(!!recovered.found);
      setCompletedOrder(saved);setCheckoutStep(saved.paymentMethod==='payu'?'payu_pay':saved.paymentMethod==='upi'?'upi_pay':saved.paymentMethod==='udecspay'?'udecspay_pay':'complete');if(!recovered.found)clearCart();onOrderSuccess(saved);
    }catch(e){if(e instanceof Error&&/total changed|no longer available|unavailable|out of stock|Insufficient stock/i.test(e.message))attempt.current=null;setOrderError((e instanceof Error?e.message:'Order could not be confirmed')+'. Cart kept. Retry keeps the same order reference; it does not start a second order.');}
    finally{requestBusy.current=false;setIsProcessing(false);}
  };

  const requestPayLink=async()=>{if(!completedOrder||payLinkBusy)return;setPayLinkBusy(true);setPayLinkError('');try{const api=customerOrderClient();const r=await api.payLink(completedOrder.id);const url=String((r&&(r.payUrl||(r.order&&r.order.udecsPayUrl)))||'');if(!/^https:\/\//.test(url))throw Error('Payment link unavailable. Contact UDECS with this order ID.');setUdecsPayUrl(url);}catch(e){const m=e instanceof Error?e.message:'Payment link unavailable';setPayLinkError(/expired/i.test(m)?'This payment link expired. Tap Retry to get a fresh one.':m);}finally{setPayLinkBusy(false)}};
  const openPayU=async()=>{if(!completedOrder||payuBusy)return;setPayuBusy(true);setPayuError('');try{const u=customerAuth.currentUser;if(!isVerifiedGoogleCustomer(u))throw Error('Sign in to the original Google account first');const r=await fetch('https://udecs-payu-api.sksaharukhossain1996.workers.dev/api/payu/customer/form',{method:'POST',headers:{Authorization:'Bearer '+await u!.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({orderId:completedOrder.id})});const d=await r.json();if(!r.ok)throw Error(d.error||'PayU unavailable');if(d.action!=='https://secure.payu.in/_payment'||d.fields.udf1!==completedOrder.id||d.fields.amount!==Number(completedOrder.totalAmount).toFixed(2))throw Error('Gateway total mismatch. Do not pay.');const f=document.createElement('form');f.method='post';f.action=d.action;for(const[k,v]of Object.entries(d.fields)){const i=document.createElement('input');i.type='hidden';i.name=k;i.value=String(v);f.appendChild(i);}const b=document.createElement('button');b.type='submit';b.textContent='Continue to PayU - INR '+d.fields.amount;b.className='rounded border px-4 py-3';f.appendChild(b);gatewayRef.current?.replaceChildren(f);}catch(e){setPayuError(e instanceof Error?e.message:'Gateway unavailable');}finally{setPayuBusy(false);}};
  if(checkoutStep==='udecspay_pay'&&completedOrder)return <div className="udecs-checkout fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"><section className="bg-white rounded p-6 max-w-lg space-y-4"><h3 className="text-xl font-bold">Pay with UDECS Pay</h3><p className="font-mono text-sm">{completedOrder.id}</p><p>Total INR {completedOrder.totalAmount}. Order saved, payment not confirmed.</p><p>You will finish this payment on our own UDECS Pay page (pay.udecs.store) by UPI, card or net banking. The page shows the same order number and total. Review it before paying, and do not pay twice.</p>{udecsPayUrl?<a href={udecsPayUrl} className="udecs-pay-cta block text-center rounded border px-4 py-3 font-semibold">Continue to UDECS Pay - INR {completedOrder.totalAmount}</a> :<div className="space-y-2"><p role="alert">{(payLinkError||'Payment link unavailable. Contact UDECS with this order ID.')}</p><button type="button" disabled={payLinkBusy} onClick={()=>void requestPayLink()} className="udecs-pay-cta w-full rounded border px-4 py-3 font-semibold">{payLinkBusy?'Creating payment link...':'Retry payment link'}</button></div>}{payLinkError&&udecsPayUrl&&<p role="alert">{payLinkError}</p>}<p className="text-xs">This screen checks your payment automatically every few seconds. Keep this order number: {completedOrder.id}</p><button className="rounded border px-4 py-3" onClick={onClose}>Close and view My Orders</button></section></div>;
  if(checkoutStep==='payu_pay'&&completedOrder)return <div className="udecs-checkout fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"><section className="bg-white rounded p-6 max-w-lg space-y-4"><h3 className="text-xl font-bold">PayU payment for saved order</h3><p>{completedOrder.id}</p><p>Total INR {completedOrder.totalAmount}. Order saved, payment not confirmed.</p><p>Review this exact total on PayU before paying. Do not pay twice. If charged but pending, contact UDECS with this order ID.</p><button disabled={payuBusy} onClick={()=>void openPayU()} className="rounded border px-4 py-3">{payuBusy?'Preparing saved payment...':'Prepare PayU payment'}</button><div ref={gatewayRef}/>{payuError&&<p role="alert">{payuError}</p>}<button className="rounded border px-4 py-3" onClick={onClose}>Close and view My Orders</button></section></div>;
  return (
    <div className="udecs-checkout fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1913]/60 backdrop-blur-xs animate-fadeIn overflow-y-auto">
      <div className="bg-[#FBFAF5] border border-[#CBCFB9] rounded-lg max-w-3xl w-full p-6 sm:p-8 shadow-2xl relative my-6 max-h-[95vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#CBCFB9] mb-6">
          <div>
            <h3 className="text-xl font-bold font-heading text-[#0F1913] flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#3C6656]" />
              <span>
                {checkoutStep === 'complete'
                  ? language === 'bn'
                    ? 'অর্ডার সফলভাবে সম্পন্ন হয়েছে!'
                    : 'Order Placed Successfully!'
                  : checkoutStep === 'upi_pay'
                  ? 'UPI Payment'
                  : language === 'bn'
                  ? 'নিরাপদ চেকআউট ও বিলিং'
                  : gatewayVerification?'Gateway verification - no delivery':'Secure Checkout & Tax Billing'}
              </span>
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#E4E8D9] text-[#565F52]"
            aria-label="Close checkout"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!catalogReady&&<p role="status" className="rounded border p-3">Checking current prices and stock. If this does not finish, close checkout and retry. No order can be submitted yet.</p>}
        {/* STEP 1: Details & Billing Form */}
        {checkoutStep === 'details'&&!quoteShipping&&(!identityReady||!isVerifiedGoogleCustomer(customer))&&<section className="space-y-4 p-4"><h3 className="text-xl font-bold">Sign in before ordering</h3><p>Sign in with Google or use an email link from the customer portal. Your cart stays here while you sign in.</p><p className="text-sm">Google sign-in shares your basic profile and email, not your Gmail inbox. It does not verify your phone number.</p><button type="button" disabled={!identityReady||loginBusy} onClick={signInForOrder} className="w-full rounded bg-[#182620] p-3 text-white">{!identityReady?'Checking customer sign-in...':loginBusy?'Opening Google...':'Sign in with Google to continue'}</button><a href="/?customer-portal=1" className="block underline">Sign up / log in by email link</a>{loginError&&<p role="alert">{loginError}</p>}</section>}
        {checkoutStep === 'details'&&!quoteShipping&&identityReady&&isVerifiedGoogleCustomer(customer)&&(!registrationChecked||!registrationReady)&&<section className="space-y-3 p-4"><h3 className="text-xl font-bold">Complete customer registration</h3><p>{!registrationChecked?'Checking saved customer details...':'Save your name, contact and delivery address before purchasing. Your cart stays here.'}</p><a className="block underline" href="/?customer-portal=1">Open customer registration</a>{loginError&&<p role="alert">{loginError}</p>}</section>}
        {checkoutStep === 'details'&&(quoteShipping||(identityReady&&isVerifiedGoogleCustomer(customer)&&registrationReady)) && (
          <form onSubmit={handleSubmit} className="space-y-6">
            {!quoteShipping&&<p className="rounded border p-3">Signed in as {customer?.email}. Your order email uses this verified account.</p>}
            {loginError&&<p role="alert">{loginError}</p>}
            {orderError&&<p role="alert">{orderError}</p>}
            {/* One notice at a time - three stacked grey boxes read as three problems. */}
            {!orderError&&(attempt.current
              ? <p className="rounded border p-3">An earlier request is not yet confirmed. Retrying sends those original details, not edited fields. Do not pay until an order is confirmed.</p>
              : wasRecovered
                ? <p className="rounded border p-3">Your earlier saved order was recovered. No second order was placed. Your current cart was kept.</p>
                : recoverOnLoad
                  ? <p className="rounded border p-3">An earlier order request may still need confirmation. This checkout will check that reference before creating any new order.</p>
                  : null)}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              {/* Customer and Shipping Details */}
              <div className="md:col-span-7 space-y-4">
                <h4 className="text-sm font-bold text-[#0F1913] uppercase tracking-wider font-heading border-b border-[#CBCFB9] pb-1">
                  1. {language === 'bn' ? 'গ্রাহকের তথ্য ও ডেলিভারি ঠিকানা' : 'Customer & Shipping Address'}
                </h4>

                {isAppCheckout(window.location.pathname)&&<div className="rounded border border-[#CBCFB9] bg-[#F7F8F3] p-3 text-sm leading-relaxed">
                  <p className="font-semibold text-[#0F1913]">Where we deliver</p>
                  <p>All India, by courier. Orders reach in <b>5-7 days from dispatch</b>. Remote or limited-courier PIN codes can take a little longer.</p>
                  <p>We deliver inside India only. We do not ship outside India.</p>
                  <p>Retail returns within 7 days of delivery on unused products. Wholesale (B2B) orders have no return after dispatch.</p>
                </div>}

                {savedAddrs.length>0&&<div><label className="block text-xs font-semibold text-[#182620] mb-1">Saved addresses</label><select className="w-full p-2 border rounded text-sm bg-white" defaultValue={savedAddrs.find((a:any)=>a.isDefault)?.id||savedAddrs[0].id} onChange={e=>{const a=savedAddrs.find((x:any)=>x.id===e.target.value);if(a)applySaved(a)}}>{savedAddrs.map((a:any)=><option key={a.id} value={a.id}>{a.isDefault?"\u2714 ":""}{a.label}: {a.address.slice(0,40)}, {a.pincode}</option>)}</select></div>}
                <div>
                  <label className="block text-xs font-semibold text-[#182620] mb-1">
                    {language === 'bn' ? 'পুরো নাম *' : 'Full Name *'}
                  </label>
                  <input
                    type="text"
                    name="name"
                    required
                    placeholder="e.g. Mohammad Farooq / Tanmoy Roy"
                    value={formData.name}
                    onChange={handleInputChange}
                    className="w-full text-xs bg-white border border-[#CBCFB9] rounded p-2.5 text-[#0F1913] focus:border-[#A87C1F] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#182620] mb-1">
                      {language === 'bn' ? 'ইমেইল ঠিকানা *' : 'Email Address *'}
                    </label>
                    <input
                      type="email"
                      name="email"
                      readOnly={!quoteShipping}
                      required
                      placeholder="e.g. farooq@gmail.com"
                      value={formData.email}
                      onChange={handleInputChange}
                      className="w-full text-xs bg-white border border-[#CBCFB9] rounded p-2.5 text-[#0F1913] focus:border-[#A87C1F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#182620] mb-1">
                      {language === 'bn' ? 'মোবাইল নম্বর (SMS ট্র্যাকিংয়ের জন্য) *' : 'Phone Number (for order support) *'}
                    </label>
                    <PhoneField required value={formData.phone} onChange={v=>setFormData(old=>({...old,phone:v}))} inputClassName="w-full text-xs bg-white border border-[#CBCFB9] rounded p-2.5 text-[#0F1913] focus:border-[#A87C1F] focus:outline-none"/>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#182620] mb-1">
                    {language === 'bn' ? 'ডেলিভারি ঠিকানা ও বাড়ি/দোকান নং *' : 'Delivery Street Address *'}
                  </label>
                  <input
                    type="text"
                    name="address"
                    required
                    placeholder="Shop/Flat No., Building Name, Street"
                    value={formData.address}
                    onChange={handleInputChange}
                    className="w-full text-xs bg-white border border-[#CBCFB9] rounded p-2.5 text-[#0F1913] focus:border-[#A87C1F] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#182620] mb-1">
                      {language === 'bn' ? 'শহর / জেলা' : 'City / District'}
                    </label>
                    <input
                      type="text"
                      name="city"
                      value={formData.city}
                      onChange={handleInputChange}
                      className="w-full text-xs bg-white border border-[#CBCFB9] rounded p-2.5 text-[#0F1913]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#182620] mb-1">
                      {language === 'bn' ? 'রাজ্য' : 'State'}
                    </label>
                    <select
                      name="state"
                      value={formData.state}
                      onChange={handleInputChange}
                      className="w-full text-xs bg-white border border-[#CBCFB9] rounded p-2.5 text-[#0F1913]"
                    >
                      <option value="West Bengal">West Bengal (19)</option>
                      <option value="Bihar">Bihar (10)</option>
                      <option value="Jharkhand">Jharkhand (20)</option>
                      <option value="Assam">Assam (18)</option>
                      <option value="Odisha">Odisha (21)</option>
                      <option value="Delhi">Delhi (07)</option>
                      <option value="Maharashtra">Maharashtra (27)</option>
                      <option value="Karnataka">Karnataka (29)</option>
                      <option value="Other">Other States</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#182620] mb-1">
                      {language === 'bn' ? 'পিনকোড' : 'PIN Code'}
                    </label>
                    <input
                      type="text"
                      name="pincode"
                      value={formData.pincode}
                      onChange={handleInputChange}
                      className="w-full text-xs bg-white border border-[#CBCFB9] rounded p-2.5 text-[#0F1913]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#182620] mb-1 flex items-center justify-between">
                    <span>{language === 'bn' ? 'জিএসটি নম্বর (ঐচ্ছিক - B2B ট্যাক্স ক্রেডিটের জন্য)' : 'GSTIN (Optional for B2B Input Tax Credit)'}</span>
                    <span className="text-[10px] text-[#A87C1F]">GST Input Credit</span>
                  </label>
                  <input
                    type="text"
                    name="gstin"
                    placeholder="e.g. 19AAECF1234K1Z5"
                    value={formData.gstin}
                    onChange={handleInputChange}
                    className="w-full text-xs bg-white border border-[#CBCFB9] rounded p-2.5 text-[#0F1913] uppercase font-mono"
                  />
                </div>

                {!gatewayVerification&&!quoteShipping&&<OrderWhatsAppPreferences language={whatsappLanguage} accepted={whatsappUpdates} disabled={isProcessing||!!attempt.current} onLanguageChange={setWhatsappLanguage} onAcceptedChange={setWhatsappUpdates}/>}

                {/* Payment Selection */}
                <div className="pt-2" hidden={quoteShipping}>
                  <h4 className="text-sm font-bold text-[#0F1913] uppercase tracking-wider font-heading border-b border-[#CBCFB9] pb-1 mb-2.5">
                    2. {language === 'bn' ? 'পেমেন্ট মেথড নির্বাচন করুন' : 'Select Payment Method'}
                  </h4>

                  <div className="space-y-2">
                    {!gatewayVerification&&<label className="flex items-center gap-3 p-3 bg-white border rounded cursor-pointer"><input type="radio" name="payment" checked={paymentMethod==='udecspay'} onChange={()=>setPaymentMethod('udecspay')}/><span><b>UDECS Pay</b> - UPI, cards and net banking on our own payment page (pay.udecs.store). A 3% shopping charge applies. Review final total before paying.</span></label>}
                    <label className="flex items-center gap-3 p-3 bg-white border rounded"><input type="radio" name="payment" checked={gatewayVerification||paymentMethod==='payu'} onChange={()=>setPaymentMethod('payu')}/><span>PayU - UPI, cards and net banking. A 3% shopping charge applies. Review final total before paying.</span></label>
                    <label className={gatewayVerification?"hidden":"flex items-center gap-3 p-3 bg-white border border-[#CC9A2E] rounded cursor-pointer"}>
                      <input
                        type="radio"
                        name="payment"
                        disabled={gatewayVerification}
                        checked={paymentMethod === 'upi'}
                        onChange={() => setPaymentMethod('upi')}
                        className="accent-[#CC9A2E]"
                      />
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F1913]">
                            PayU merchant QR - manual verification
                          </span>
                          <span className="text-[10px] bg-[#CC9A2E]/20 text-[#A87C1F] font-semibold px-2 py-0.5 rounded">
Verification required
                          </span>
                        </div>
                        <p className="text-[11px] text-[#565F52]">
                          Scan the PayU merchant QR after saving your order. Payment stays pending until verified. A 3% shopping charge applies.
                        </p>
                      </div>
                    </label>

                    {!gatewayVerification && <label className="flex items-center gap-3 p-3 bg-white border rounded cursor-pointer"><input type="radio" name="payment" checked={paymentMethod==='cod'} onChange={()=>setPaymentMethod('cod')} className="accent-[#CC9A2E]"/><span><b>Cash on Delivery (COD)</b> - pay cash when the order arrives. The seller confirms your order before dispatch. A flat &#8377;95 COD charge applies, plus the 3% shopping charge, both shown in the total.</span></label>}
                  </div>
                </div>
              </div>

              {/* Order Summary & Tax Breakdown */}
              <div className="md:col-span-5 bg-[#EEF0E7] p-4 sm:p-5 rounded-md border border-[#CBCFB9] flex flex-col justify-between">
                <div>
                  <h4 className="text-sm font-bold text-[#0F1913] uppercase tracking-wider font-heading border-b border-[#CBCFB9] pb-1.5 mb-3">
                    {gatewayVerification?'Verification summary':language === 'bn' ? 'অর্ডারের বিবরণ ও জিএসটি' : 'Order Summary & GST'}
                  </h4>

                  <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                    {checkoutItems.map((item, idx) => {
                      const wp = Number(item.product.wholesalePrice);
                      const isWs =
                        wp > 0 &&
                        (item.isWholesale === true ||
                          (Number(item.product.minWholesaleQty) > 1 &&
                            item.quantity >= Number(item.product.minWholesaleQty)));
                      const price = isWs ? wp : Number(item.product.price);
                      return (
                        <div
                          key={idx}
                          className="flex justify-between items-start text-xs border-b border-[#CBCFB9]/50 pb-2"
                        >
                          <div>
                            <span className="font-semibold text-[#0F1913] block line-clamp-1">
                              {customerProductTitle(item.product, language)}
                            </span>
                            <span className="text-[11px] text-[#565F52]">
                              Qty: {item.quantity} × {formatPrice(price)}
                              {!gatewayVerification&&isWs && ' (Wholesale)'}
                            </span>
                          </div>
                          <span className="font-bold text-[#0F1913]">
                            {formatPrice(price * item.quantity)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Calculations */}
                  <div className="pt-3 border-t border-[#CBCFB9] space-y-1.5 text-xs text-[#565F52]">
                    <div className="flex justify-between">
                      <span>{gatewayVerification?'Gateway verification:':'Taxable Value:'}</span>
                      <span>{formatPrice(gatewayVerification?50:taxableAmount)}</span>
                    </div>

                    {!gatewayVerification&&(isWestBengal ? (
                      <>
                        <div className="flex justify-between">
                          <span>CGST:</span>
                          <span>{formatPrice(cgst)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>SGST:</span>
                          <span>{formatPrice(sgst)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between">
                        <span>IGST:</span>
                        <span>{formatPrice(igst)}</span>
                      </div>
                    ))}

                    <div className="flex justify-between">
                      <span>{gatewayVerification?'No delivery:':quoteShipping ? 'Shipping:' : roundMoney(subtotal)>=1000&&paymentMethod!=='cod'?'Shipping (free on products INR 1,000+):':paymentMethod==='cod'?'Shipping (COD flat):':'Shipping (flat):'}</span>
                      <span className="text-[#3C6656] font-semibold whitespace-nowrap pl-2">
                        {quoteShipping ? 'Quoted separately, not included' : formatPrice(shippingFee)}
                      </span>
                    </div>

                    {!gatewayVerification&&!quoteShipping&&<>
                      <div className="flex justify-between"><span>Shopping charge (3% of products):</span><span className="whitespace-nowrap pl-2">{formatPrice(shoppingCharge)}</span></div>
                    </>}

                    <div className="pt-2 border-t border-[#CBCFB9] flex justify-between items-baseline text-sm font-bold text-[#0F1913]">
                      <span>{quoteShipping ? 'Goods + GST (shipping extra):' : 'Total Amount:'}</span>
                      <span className="text-lg font-black text-[#3C6656]">
                        {formatPrice(totalAmount)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-3">
                  <button
                    type="submit"
                    className="w-full bg-[#0F1913] hover:bg-[#182620] text-white py-3 px-4 rounded font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-sm"
                  >
                    <Lock className="w-4 h-4 text-[#CC9A2E]" />
                    <span>
                      {quoteShipping ? 'Send order request for shipping quote on WhatsApp' : gatewayVerification||paymentMethod==='payu' ? 'Save order and continue to PayU' : paymentMethod === 'udecspay' ? 'Save order and continue to UDECS Pay' : paymentMethod === 'upi'
                        ? language === 'bn'
                          ? 'অর্ডার করুন ও UPI QR দেখুন'
                          : 'Place Order & Show UPI QR'
                        : language === 'bn'
                        ? 'ক্যাশ অন ডেলিভারিতে নিশ্চিত করুন'
                        : 'Confirm Cash on Delivery Order'}
                    </span>
                  </button>

                  <div className="mt-2 text-center text-[10px] text-[#565F52]">
                    {quoteShipping ? 'Availability and shipping confirmed before payment. No payment or order is completed here.' : gatewayVerification||paymentMethod==='payu'?'Order saved before payment. Review final total on PayU.':paymentMethod==='udecspay'?'Order saved before payment. Review final total on UDECS Pay.':paymentMethod==='cod'?'COD order · We confirm before dispatch · Pay cash on delivery':'PayU merchant QR · Payment pending verification · Order summary'}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[10px] text-[#565F52]">
                    <span>By continuing you accept</span>
                    <a href="/terms-and-conditions.html" target="_blank" rel="noopener" className="underline">Terms and conditions</a>
                    <span aria-hidden="true">·</span>
                    <a href="/payment-policy.html" target="_blank" rel="noopener" className="underline">Payment policy</a>
                    <span aria-hidden="true">·</span>
                    <a href="/shipping-policy.html" target="_blank" rel="noopener" className="underline">Shipping policy</a>
                    <span aria-hidden="true">·</span>
                    <a href="/return-refund-policy.html" target="_blank" rel="noopener" className="underline">Return and refund policy</a>
                  </div>
                </div>
              </div>
            </div>
          </form>
        )}

        {/* STEP 2: UPI QR Payment (order already placed as pending) */}
        {checkoutStep === 'upi_pay' && completedOrder && (
          <div className="space-y-6">
            <div className="bg-[#182620] text-white p-5 rounded-lg border border-[#CC9A2E]/40 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <span className="text-xs font-mono text-[#B9BFAE]">PAYU MERCHANT QR PAYMENT</span>
                <div className="text-right">
                  <span className="text-xs text-[#B9BFAE] block">Payable:</span>
                  <span className="text-lg font-black text-[#CC9A2E]">
                    {formatPrice(completedOrder.totalAmount)}
                  </span>
                </div>
              </div>

              <div className="text-center">
                <div className="bg-white p-4 rounded-lg inline-block">
                  <img src={PAYU_MERCHANT_QR_IMAGE} alt="PayU merchant QR. Payment pending verification." className="w-64 h-auto" />
                </div>
              </div>

              <div className="text-center space-y-1">
                <p className="text-sm font-bold">Scan with GPay, PhonePe, Paytm or any UPI app</p>
                <p className="text-xs text-[#B9BFAE]">
                  UPI ID: <span className="font-mono text-white font-semibold">{UPI_ID}</span>
                  {' '}&middot; {UPI_PAYEE_NAME}
                </p>
                <p className="text-xs text-[#B9BFAE]">
                  Order Ref: <span className="font-mono text-white">{completedOrder.id}</span>
                </p>
              </div>

              <p className="text-xs text-[#B9BFAE] text-center">
                This QR does not include an amount or order number. Enter the exact payable
                total shown above in your UPI app. Keep your order reference for verification.
              </p>

              <p className="text-[11px] text-[#B9BFAE] text-center">
                Payment remains pending until UDECS verifies it against payment records.
                A screenshot or UPI reference alone is not proof of payment.
              </p>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setCheckoutStep('complete')}
                className="bg-[#0F1913] text-white font-bold px-6 py-3 rounded text-sm hover:bg-[#182620] transition-all"
              >
                Continue to order summary
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Order Completed & Tax Invoice Ready */}
        {checkoutStep === 'complete' && completedOrder && (
          <div className="space-y-6 animate-scaleIn">
            <div className="text-center py-4 bg-[#E4E8D9] rounded-lg border border-[#CBCFB9] space-y-2">
              <CheckCircle className="w-12 h-12 text-[#3C6656] mx-auto mb-1" />
              <h4 className="text-xl font-black text-[#0F1913] font-heading">
                {completedOrder.paymentStatus === 'paid' && completedOrder.paymentMethod === 'udecspay'
                    ? 'Payment received - order confirmed'
                    : completedOrder.paymentMethod === 'upi'
                    ? language === 'bn'
                      ? 'অর্ডার রিসিভ হয়েছে!'
                      : 'Order Received - Payment Verification Pending'
                    : language === 'bn'
                      ? 'অর্ডার কনফার্ম হয়েছে!'
                      : 'COD Order Saved'}
              </h4>
              <p className="text-xs text-[#565F52]">
                Order Reference ID:{' '}
                <span className="font-mono font-bold text-[#0F1913] text-sm">
                  {completedOrder.id}
                </span>
              </p>
              <div className="inline-flex items-center gap-2 bg-[#25D366]/15 border border-[#25D366]/40 text-[#128C7E] px-3 py-1 rounded-full text-[11px] font-bold">
                <span className="w-2 h-2 rounded-full bg-[#25D366] animate-pulse"></span>
                <span>
                  {completedOrder.paymentStatus === 'paid' && completedOrder.paymentMethod === 'udecspay'
                    ? 'Payment received. Receipt emailed to you; dispatch follows once packed.'
                    : language === 'bn'
                    ? 'অর্ডার সেভ হয়েছে - WhatsApp এ কনফার্মেশন আসবে'
                    : 'Order saved. Payment pending; dispatch not confirmed.'}
                </span>
              </div>
            </div>

            {/* Printable Tax Invoice Container */}
            <div
              id="printable-area"
              className="bg-white p-6 rounded border border-[#CBCFB9] text-xs text-[#0F1913] space-y-4"
            >
              {/* Invoice Header with Transparent Brand Logo */}
              <div className="flex justify-between items-start border-b border-[#CBCFB9] pb-4">
                <div className="space-y-1">
                  <div className="mb-2">
                    <BrandLogo size="sm" />
                  </div>
                  <h5 className="font-black text-sm text-[#0F1913] tracking-tight">
                    {company.name}
                  </h5>
                  <p className="text-[11px] text-[#565F52]">{company.address}</p>
                  <p className="text-[11px] font-bold text-[#0F1913]">GSTIN: {company.gstin}</p>
                  <p className="text-[11px] text-[#565F52]">
                    Email: {company.emailGmail} · Customer Support: udecs.store@gmail.com · WhatsApp: {company.whatsapp} · Call: +91 80 6558 8424
                  </p>
                </div>
                <div className="text-right">
                  <span className="bg-[#182620] text-[#CC9A2E] font-bold px-2 py-0.5 rounded text-[10px] uppercase font-mono">
                    ORDER SUMMARY
                  </span>
                  <p className="font-mono font-bold mt-1 text-sm">{completedOrder.id}</p>
                  <p className="text-[11px] text-[#565F52]">
                    Date: {completedOrder.createdAt.slice(0, 10)}
                  </p>
                  <p className="text-[11px] text-[#565F52]">
                    Payment: {completedOrder.paymentMethod.toUpperCase()} (Txn: {completedOrder.payuTxnId})
                  </p>
                </div>
              </div>

              {/* Billed to */}
              <div className="grid grid-cols-2 gap-4 border-b border-[#CBCFB9] pb-3 text-[11px]">
                <div>
                  <span className="font-bold text-[#565F52] block">BILLED TO:</span>
                  <p className="font-semibold text-[#0F1913]">{completedOrder.customerName}</p>
                  <p>{completedOrder.shippingAddress}</p>
                  <p>{completedOrder.city}, {completedOrder.state} - {completedOrder.pincode}</p>
                  <p>Ph: {completedOrder.customerPhone} · Email: {completedOrder.customerEmail}</p>
                  {completedOrder.gstin && (
                    <p className="font-bold text-[#A87C1F]">Customer GSTIN: {completedOrder.gstin}</p>
                  )}
                </div>
                <div>
                  <span className="font-bold text-[#565F52] block">DISPATCH & LOGISTICS:</span>
                  <p>Courier: <span className="font-semibold">{completedOrder.courierName}</span></p>
                  <p>Tracking AWB: <span className="font-mono font-bold">{completedOrder.trackingNumber}</span></p>
                  <p>Status: <span className="text-[#3C6656] font-semibold uppercase">{completedOrder.orderStatus}</span></p>
                  <p className="text-[#565F52] mt-1">No live courier tracking is connected.</p>
                </div>
              </div>

              {/* Item Table */}
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#CBCFB9] text-[#565F52] text-[10px] uppercase">
                    <th className="py-1.5">Description</th>
                    <th className="py-1.5">HSN</th>
                    <th className="py-1.5 text-center">Qty</th>
                    <th className="py-1.5 text-right">Unit Rate</th>
                    <th className="py-1.5 text-right">GST %</th>
                    <th className="py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#CBCFB9]/40 text-[11px]">
                  {completedOrder.items.map((it, i) => (
                    <tr key={i}>
                      <td className="py-2 font-medium">{it.name} ({it.sku})</td>
                      <td className="py-2 font-mono">{it.hsn}</td>
                      <td className="py-2 text-center">{it.quantity}</td>
                      <td className="py-2 text-right">{formatPrice(it.unitPrice)}</td>
                      <td className="py-2 text-right">{it.gstRate}%</td>
                      <td className="py-2 text-right font-semibold">{formatPrice(it.totalPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Totals Breakdown */}
              <div className="border-t border-[#CBCFB9] pt-3 flex justify-end">
                <div className="w-64 space-y-1 text-right text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-[#565F52]">Taxable Subtotal:</span>
                    <span>{formatPrice(completedOrder.taxableAmount)}</span>
                  </div>
                  {completedOrder.cgst > 0 && (
                    <div className="flex justify-between">
                      <span className="text-[#565F52]">CGST:</span>
                      <span>{formatPrice(completedOrder.cgst)}</span>
                    </div>
                  )}
                  {completedOrder.sgst > 0 && (
                    <div className="flex justify-between">
                      <span className="text-[#565F52]">SGST:</span>
                      <span>{formatPrice(completedOrder.sgst)}</span>
                    </div>
                  )}
                  {completedOrder.igst > 0 && (
                    <div className="flex justify-between">
                      <span className="text-[#565F52]">IGST:</span>
                      <span>{formatPrice(completedOrder.igst)}</span>
                    </div>
                  )}
                  {completedOrder.smallOrderDeliveryFee!==undefined&&<>
                    <div className="flex justify-between"><span>Delivery:</span><span>{formatPrice(completedOrder.shippingFee||0)}</span></div>
                    {completedOrder.smallOrderDeliveryFee>0&&<div className="flex justify-between"><span>Delivery charge:</span><span>{formatPrice(completedOrder.smallOrderDeliveryFee)}</span></div>}
                    <div className="flex justify-between"><span>Shopping charge:</span><span>{formatPrice(completedOrder.shoppingCharge||0)}</span></div>
                  </>}
                  <div className="flex justify-between font-bold text-sm text-[#0F1913] pt-1 border-t border-[#CBCFB9]">
                    <span>Order Total:</span>
                    <span className="text-[#3C6656]">{formatPrice(completedOrder.totalAmount)}</span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#CBCFB9] flex justify-between items-center text-[10px] text-[#565F52]">
                <span>This order summary is not proof of payment or a confirmed dispatch.</span>
                <span className="font-semibold text-[#0F1913]">For UNICK DIGITAL E-COMMERCE SOLUTIONS</span>
              </div>
            </div>

            {/* Print and Close Actions */}
            <div className="flex flex-col sm:flex-row gap-3 no-print">
              <a
                href={generateWhatsAppLink(
                  company.whatsapp,
                  buildOrderPlacedMessage(completedOrder, whatsappConfig, language === 'bn' ? 'bn' : 'en')
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-[#25D366] hover:bg-[#1EBE5D] text-white py-3 px-4 rounded text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-xs"
              >
                <MessageSquare className="w-4 h-4 fill-current" />
                <span>{language === 'bn' ? 'WhatsApp-এ ইনভয়েস দেখুন' : 'View on WhatsApp'}</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>

              <InvoiceDownloadButton order={completedOrder} company={company} language={language} />

              <button
                onClick={() => window.print()}
                className="flex-1 bg-[#182620] hover:bg-[#0F1913] text-white py-3 px-4 rounded text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
              >
                <Printer className="w-4 h-4 text-[#CC9A2E]" />
                <span>{language === 'bn' ? 'অর্ডার সারাংশ প্রিন্ট করুন' : 'Print Order Summary'}</span>
              </button>

              <button
                onClick={onClose}
                className="bg-[#E4E8D9] hover:bg-[#CBCFB9] text-[#0F1913] py-3 px-6 rounded text-xs font-semibold"
              >
                {language === 'bn' ? 'বন্ধ করুন' : 'Done & Return'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
// pricing v4
