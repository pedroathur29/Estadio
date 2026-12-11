// Every amount the site shows comes from here. No imports, so it can be checked outside the browser.
export const FEE_RATE = 0.1;

const cents = (v) => Math.round(v * 100) / 100;

const feeOn = (value, member) => (member?.noFee ? 0 : cents(value * FEE_RATE));

/** What one ticket of face value `value` costs, service fee included. */
export const priceWithFee = (value, member) => cents(value + feeOn(value, member));

/** Lines and totals of a selection. `member` is the membership plan, if any. */
export function computeTotals(price, seats, ticketTypes, member) {
  const lines = seats.map((s) => {
    const type = ticketTypes[s.key] || 'inteira';
    const value = type === 'meia' ? price / 2 : price;
    return { ...s, type, value };
  });
  const subtotal = lines.reduce((n, l) => n + l.value, 0);
  // the member discount covers one full-price ticket and does not stack with the half price
  const discount = member && lines.some((l) => l.type === 'inteira') ? cents(price * member.off) : 0;
  const fee = feeOn(subtotal - discount, member);
  return { lines, subtotal, discount, fee, total: cents(subtotal - discount + fee) };
}
