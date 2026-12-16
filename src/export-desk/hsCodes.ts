/*
 ITC-HS suggestion for the export desk.
 The HS code on a shipping bill is the exporter's own legal declaration, so this
 only proposes a code from the product name and the owner confirms or replaces it.
 Codes follow the Indian Trade Classification (HS) 2022 chapters that cover the
 UDECS catalogue: cookware and kitchenware, small appliances, plastic storage,
 sports and fitness goods, hand tools and hardware.
*/

export type HsRule = {
  match: RegExp;
  hs: string;
  label: string;
  unit: string;
  basis: string;
};

export const HS_RULES: HsRule[] = [
  { match: /non.?stick|tawa|kadai|kadhai|frypan|fry pan|saucepan|casserole|handi|pressure cooker|cookware|dosa|roti/i, hs: '76151020', label: 'Aluminium non-stick cookware / kitchenware', unit: 'PCS', basis: 'Chapter 76 - aluminium table, kitchen or other household articles' },
  { match: /steel|stainless/i, hs: '73239390', label: 'Stainless steel kitchen or household article', unit: 'PCS', basis: 'Chapter 73 - iron and steel household articles' },
  { match: /blender|mixer|grinder|juicer|chopper|beater|whisk/i, hs: '85094010', label: 'Domestic food grinder / mixer / juicer', unit: 'PCS', basis: 'Chapter 85 - electro-mechanical domestic appliances' },
  { match: /steamer|iron\b|kettle|toaster|oven|induction|heater|hotpot|casserole electric/i, hs: '85167990', label: 'Electro-thermic domestic appliance', unit: 'PCS', basis: 'Chapter 85 - electro-thermic appliances' },
  { match: /storage|container|organizer|organiser|box|rack|holder|stand|hanger|basket|tray/i, hs: '39249090', label: 'Plastic household / storage article', unit: 'PCS', basis: 'Chapter 39 - plastic tableware and household articles' },
  { match: /dumbbell|barbell|kettlebell|weight|plate\b/i, hs: '95069190', label: 'Fitness / gym equipment (weights)', unit: 'PCS', basis: 'Chapter 95 - articles for general physical exercise' },
  { match: /yoga mat|mat\b|resistance band|skipping|rope/i, hs: '95069190', label: 'Fitness / exercise article', unit: 'PCS', basis: 'Chapter 95 - articles for general physical exercise' },
  { match: /racket|racquet|bat\b|ball\b|football|volleyball|basketball|shuttle/i, hs: '95066990', label: 'Sports goods - racket, bat or ball', unit: 'PCS', basis: 'Chapter 95 - sports equipment' },
  { match: /treadmill|cycle|bicycle|exercise bike/i, hs: '95069110', label: 'Exercise / fitness machine', unit: 'PCS', basis: 'Chapter 95 - fitness machines' },
  { match: /drill|screwdriver|spanner|wrench|pliers|hammer|tool kit|toolkit|socket/i, hs: '82055990', label: 'Hand tool', unit: 'PCS', basis: 'Chapter 82 - hand tools' },
  { match: /blade|saw|cutting disc|grinder disc/i, hs: '82029900', label: 'Tool blade / saw', unit: 'PCS', basis: 'Chapter 82 - interchangeable tools' },
  { match: /lock|hinge|handle|fitting|hardware/i, hs: '83024190', label: 'Base metal fitting / hardware', unit: 'PCS', basis: 'Chapter 83 - miscellaneous articles of base metal' },
  { match: /bottle|flask|thermos|jug/i, hs: '96170010', label: 'Vacuum flask / insulated container', unit: 'PCS', basis: 'Chapter 96 - vacuum flasks' },
  { match: /towel|cloth|mop|brush|cleaning/i, hs: '63071090', label: 'Cleaning cloth / mop', unit: 'PCS', basis: 'Chapter 63 - made up textile articles' },
];

const FALLBACK: HsRule = {
  match: /.^/,
  hs: '39249090',
  label: 'Household article - confirm chapter with CHA',
  unit: 'PCS',
  basis: 'No keyword match - owner must confirm the chapter',
};

export const suggestHs = (name: string, hsn?: string): HsRule => {
  const text = String(name || '');
  const hit = HS_RULES.find((r) => r.match.test(text));
  if (hit) return hit;
  if (hsn && String(hsn).replace(/\D/g, '').length >= 4) {
    return { ...FALLBACK, hs: String(hsn).replace(/\D/g, ''), label: 'From the store HSN of this product', basis: 'Store product HSN - confirm the 8 digit export code' };
  }
  return FALLBACK;
};

export const HS_UNITS = ['PCS', 'SET', 'KGS', 'PAIR', 'BOX', 'DOZ', 'LTR'];

export const INCOTERMS = ['FOB', 'CIF', 'CFR', 'EXW', 'FCA', 'CPT', 'CIP', 'DAP', 'DDP'];

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'INR', 'SGD', 'AUD'];

export const INDIAN_PORTS = [
  'INCCU - Kolkata Sea',
  'INCCU1 - Kolkata Air',
  'INHAL - Haldia',
  'INNSA - Nhava Sheva (JNPT)',
  'INBOM - Mumbai',
  'INMAA - Chennai',
  'INCOK - Cochin',
  'INMUN - Mundra',
  'INIXY - Kandla',
  'INDEL - Delhi ICD',
];
