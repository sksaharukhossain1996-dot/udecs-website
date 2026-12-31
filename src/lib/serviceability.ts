// Delivery serviceability check for the UDECS for You app.
//
// PhonePe Appstore held 1.4.1 because "location fetching is failing, which allows
// users to place orders using random addresses". This is deliberately a sanity
// check, not a geofence: UDECS delivers across India, and the business lives on
// Purba Medinipur and nearby rural addresses, so anything that looks like a real
// Indian address has to pass. Only clearly invalid or nonsense values are blocked.

export type AddressInput = {
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
};

export type AddressCheck = { ok: true } | { ok: false; field: keyof AddressInput; message: string };

const JUNK = ['test', 'testing', 'asdf', 'asdfgh', 'qwerty', 'abc', 'abcd', 'xxx', 'xx', 'na', 'none', 'dummy', 'fake', 'sample', 'nil', 'null', 'address', 'city', 'state'];
const letters = (v: string) => (v.match(/[A-Za-z]/g) || []).length;

function junkish(v: string) {
  const s = v.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return true;
  if (JUNK.includes(s)) return true;
  // keyboard runs and single repeated letters: "aaaa", "asdfasdf"
  if (/^(.)\1+$/.test(s)) return true;
  if (JUNK.some(j => j.length > 2 && s === j.repeat(Math.ceil(s.length / j.length)).slice(0, s.length))) return true;
  return false;
}

function checkPlace(value: string, field: 'city' | 'state', label: string): AddressCheck | null {
  const v = (value || '').trim();
  if (v.length < 3) return { ok: false, field, message: `Enter your ${label}.` };
  if (letters(v) < 3 || !/^[A-Za-z][A-Za-z .'\-()]*$/.test(v)) {
    return { ok: false, field, message: `${label[0].toUpperCase()}${label.slice(1)} should be a place name in letters.` };
  }
  if (junkish(v)) return { ok: false, field, message: `${label[0].toUpperCase()}${label.slice(1)} does not look like a real place. Please enter the actual ${label}.` };
  return null;
}

export function checkDeliveryAddress(a: AddressInput): AddressCheck {
  const name = (a.name || '').trim();
  if (name.length < 3 || letters(name) < 2 || junkish(name)) {
    return { ok: false, field: 'name', message: 'Enter the full name of the person receiving the order.' };
  }

  const phone = (a.phone || '').replace(/\D/g, '');
  const local = phone.length > 10 ? phone.slice(-10) : phone;
  if (local.length !== 10 || !/^[6-9]/.test(local)) {
    return { ok: false, field: 'phone', message: 'Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.' };
  }

  const addr = (a.address || '').trim();
  if (addr.length < 10 || letters(addr) < 5) {
    return { ok: false, field: 'address', message: 'Enter the full delivery address: house or building, street, village or locality.' };
  }
  const words = addr.split(/[\s,]+/).filter(w => letters(w) >= 2);
  if (words.length < 2) {
    return { ok: false, field: 'address', message: 'Enter the full delivery address: house or building, street, village or locality.' };
  }
  if (junkish(addr)) {
    return { ok: false, field: 'address', message: 'This address does not look real. Please enter the address where the courier should deliver.' };
  }

  const cityBad = checkPlace(a.city, 'city', 'city');
  if (cityBad) return cityBad;
  const stateBad = checkPlace(a.state, 'state', 'state');
  if (stateBad) return stateBad;

  const pin = (a.pincode || '').trim();
  if (!/^\d{6}$/.test(pin)) {
    return { ok: false, field: 'pincode', message: 'PIN code must be 6 digits.' };
  }
  if (pin[0] === '0') {
    return { ok: false, field: 'pincode', message: 'An Indian PIN code does not start with 0. Check the 6 digits.' };
  }
  if (/^(\d)\1{5}$/.test(pin)) {
    return { ok: false, field: 'pincode', message: 'That PIN code is not a real one. Please check it on your address.' };
  }
  const seqUp = '0123456789', seqDown = '9876543210';
  if (seqUp.includes(pin) || seqDown.includes(pin)) {
    return { ok: false, field: 'pincode', message: 'That PIN code is not a real one. Please check it on your address.' };
  }

  return { ok: true };
}

// The app runs the same web checkout as the storefront, so this check is applied
// only when the checkout was opened from the app page.
export function isAppCheckout(pathname: string) {
  return /\/customer-app(\.html)?$/.test(pathname || '');
}
