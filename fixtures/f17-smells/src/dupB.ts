export function computeInvoiceTotal(items: number[], tax: number, discount: number): number {
  let subtotal = 0;
  for (const price of items) {
    if (price > 0) {
      subtotal += price;
    }
  }
  const discounted = Math.max(0, subtotal - discount);
  const taxed = discounted * (1 + tax);
  const rounded = Math.round(taxed * 100) / 100;
  return rounded;
}
