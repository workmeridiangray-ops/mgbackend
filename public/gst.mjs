// GST maths and wording for Meridian Gray tax invoices and quotations.
// All amounts are handled in paise (whole numbers) to avoid rounding drift.

export const GST_RATES = ['0', '5', '12', '18', '28'];

export const STATES = [
  ['01', 'Jammu and Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'],
  ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'],
  ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'],
  ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'],
  ['24', 'Gujarat'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'],
  ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'], ['35', 'Andaman and Nicobar Islands'],
  ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'], ['97', 'Other Territory'],
];
const STATE_BY_CODE = new Map(STATES);
const CODE_BY_STATE = new Map(STATES.map(([code, name]) => [name.toLowerCase(), code]));

/** State code from a GSTIN (first two digits) or a state name. */
export function stateCode(value) {
  const text = String(value || '').trim();
  if (/^\d{2}/.test(text) && STATE_BY_CODE.has(text.slice(0, 2))) return text.slice(0, 2);
  return CODE_BY_STATE.get(text.toLowerCase()) || '';
}
export const stateName = code => STATE_BY_CODE.get(code) || '';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Checks format, state code and the GSTIN check digit. */
export function validGstin(value) {
  const g = String(value || '').trim().toUpperCase();
  if (!GSTIN.test(g) || !STATE_BY_CODE.has(g.slice(0, 2))) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(g[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36] === g[14];
}

const cents = value => Math.round(Number(value || 0) * 100);

/** Taxable value of a bill in paise (before GST). */
export function taxableValue(bill) {
  if (Array.isArray(bill.line_items) && bill.line_items.length)
    return bill.line_items.reduce((sum, item) => sum + Math.round(Number(item.qty || 0) * cents(item.rate)), 0);
  return Math.round(cents(bill.quantity) * cents(bill.rate) / 100);
}

/**
 * Full tax breakdown. Intra-state supply is split into CGST and SGST, inter-state is IGST.
 * When either state is unknown we treat it as intra-state, and flag it so the screen can warn.
 */
export function gstBreakdown(bill, sellerState, buyerState) {
  const taxable = taxableValue(bill);
  const rate = Number(bill.gst_rate || 0);
  const seller = stateCode(sellerState), buyer = stateCode(bill.place_of_supply || buyerState);
  const inter = Boolean(seller && buyer && seller !== buyer);
  const tax = Math.round(taxable * rate / 100);
  const half = Math.floor(tax / 2);
  return {
    taxable, rate, inter,
    cgst: inter ? 0 : half, sgst: inter ? 0 : tax - half, igst: inter ? tax : 0,
    tax, total: taxable + tax, placeOfSupply: buyer, stateKnown: Boolean(seller && buyer),
  };
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function under1000(n) {
  const out = [];
  if (n >= 100) { out.push(ONES[Math.floor(n / 100)], 'Hundred'); n %= 100; }
  if (n >= 20) { out.push(TENS[Math.floor(n / 10)]); n %= 10; }
  if (n) out.push(ONES[n]);
  return out.join(' ');
}
/** Indian-style amount in words, e.g. 123456.5 -> "Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Fifty Paise Only". */
export function rupeesInWords(paise) {
  const total = Math.round(Math.abs(paise));
  let rupees = Math.floor(total / 100);
  const ps = total % 100;
  if (!rupees && !ps) return 'Rupees Zero Only';
  const parts = [];
  for (const [unit, size] of [['Crore', 1e7], ['Lakh', 1e5], ['Thousand', 1e3]]) {
    if (rupees >= size) { parts.push(rupees >= size * 1000 && unit === 'Crore' ? rupeesInWords(Math.floor(rupees / size) * 100).replace(/^Rupees | Only$/g, '') : under1000(Math.floor(rupees / size)), unit); rupees %= size; }
  }
  if (rupees) parts.push(under1000(rupees));
  let words = parts.length ? 'Rupees ' + parts.join(' ') : 'Rupees Zero';
  if (ps) words += ' and ' + under1000(ps) + ' Paise';
  return words + ' Only';
}
