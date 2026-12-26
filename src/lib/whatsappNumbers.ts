// Boss 12 Dec 1:03 PM: two WhatsApp numbers, one rule.
// Order journeys (product pages, checkout, order confirmation) use the UDECS order line.
// Support journeys (contact, help, about, footer support link) keep the support line.
export const ORDER_WHATSAPP='918660580564';
export const ORDER_WHATSAPP_DISPLAY='+91 86605 80564';
export const SUPPORT_WHATSAPP='919845485437';
export const SUPPORT_WHATSAPP_DISPLAY='+91 98454 85437';
export const CALL_SUPPORT='+918065588424';
export const CALL_SUPPORT_DISPLAY='+91 80 6558 8424';
export const callSupportLink='tel:+918065588424';
export const orderWaLink=(text='Hi UDECS, I want to order')=>`https://wa.me/${ORDER_WHATSAPP}?text=${encodeURIComponent(text)}`;
