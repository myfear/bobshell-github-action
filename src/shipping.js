// Amounts are integer cents. Orders of $50 or more ship free.
export function shippingCents(subtotalCents) {
  return subtotalCents >= 5000 ? 0 : 499
}
