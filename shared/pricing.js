// Shared pricing, shipping and payment-plan logic.
// Used by the server (authoritative) and by the storefront (live price preview),
// so both always calculate the same numbers.

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Price per piece for a quantity, from slabs like [{min_qty:100, price:18}, ...]. */
export function slabPrice(slabs, qty) {
  const sorted = [...(slabs || [])].sort((a, b) => a.min_qty - b.min_qty);
  if (!sorted.length) return 0;
  let price = sorted[0].price; // below the first slab, the first slab's rate applies
  for (const s of sorted) if (qty >= s.min_qty) price = s.price;
  return Number(price);
}

/**
 * Resolve the customer's option picks against the product's option definitions.
 * Returns the cleaned selections and the add-on cost per piece.
 * Throws on an unknown option or choice.
 */
export function resolveOptions(productOptions, picks) {
  const out = [];
  let addon = 0;
  for (const opt of productOptions || []) {
    const pickedLabel = picks?.[opt.key];
    let choice = opt.choices.find((c) => c.label === pickedLabel);
    if (!choice) {
      if (pickedLabel !== undefined && pickedLabel !== null && pickedLabel !== '') {
        throw new Error(`Invalid choice "${pickedLabel}" for ${opt.label}`);
      }
      choice = opt.choices[0]; // default = first choice
    }
    out.push({ key: opt.key, label: opt.label, choice: choice.label, price: Number(choice.price || 0) });
    addon += Number(choice.price || 0);
  }
  return { selections: out, addonPerPiece: round2(addon) };
}

/** Price one cart line. `designMode` is 'template' or 'upload'. */
export function priceLine(product, { qty, options, designMode }, settings) {
  const q = Math.floor(Number(qty));
  if (!Number.isFinite(q) || q < 1) throw new Error('Quantity must be at least 1');
  const unit = slabPrice(product.slabs, q);
  const { selections, addonPerPiece } = resolveOptions(product.options, options);
  const designCharge = designMode === 'upload' ? Number(settings?.design?.upload_charge || 0) : 0;
  const perPiece = round2(unit + addonPerPiece);
  const lineTotal = round2(perPiece * q + designCharge);
  return {
    qty: q,
    unit_price: unit,
    addon_per_piece: addonPerPiece,
    per_piece: perPiece,
    design_charge: designCharge,
    line_total: lineTotal,
    weight_g: round2(Number(product.weight_g || 0) * q),
    selections,
  };
}

/** Find the shipping zone for a 6-digit Indian pincode (longest matching prefix wins). */
export function zoneForPincode(pincode, shipping) {
  const pin = String(pincode || '').trim();
  if (!/^[1-9][0-9]{5}$/.test(pin)) return null;
  let best = null;
  let bestLen = -1;
  for (const z of shipping.zones || []) {
    for (const p of z.prefixes || []) {
      if (p && pin.startsWith(p) && p.length > bestLen) {
        best = z;
        bestLen = p.length;
      }
    }
  }
  return best || (shipping.zones || []).find((z) => z.id === shipping.default_zone) || null;
}

/** Shipping charge by pincode zone and total weight in grams. */
export function shippingQuote(pincode, weightG, subtotal, shipping) {
  const zone = zoneForPincode(pincode, shipping);
  if (!zone) return { ok: false, error: 'Enter a valid 6-digit pincode' };
  if (shipping.free_above > 0 && subtotal >= shipping.free_above) {
    return { ok: true, zone: zone.id, zone_name: zone.name, amount: 0, free: true };
  }
  const base = Number(zone.base_weight_g || 500);
  const extraSteps = Math.max(0, Math.ceil((weightG - base) / Number(zone.step_g || 500)));
  const amount = round2(Number(zone.base_rate) + extraSteps * Number(zone.step_rate));
  return { ok: true, zone: zone.id, zone_name: zone.name, amount, days: zone.days || '' };
}

/** COD for smaller orders, part-advance for bigger ones. */
export function paymentPlan(total, payment) {
  if (total <= Number(payment.cod_limit)) {
    return { mode: 'cod', advance_due: 0, label: 'Cash on Delivery' };
  }
  const advance = Math.ceil((total * Number(payment.advance_percent)) / 100);
  return {
    mode: 'advance',
    advance_due: advance,
    label: `${payment.advance_percent}% advance (₹${advance.toLocaleString('en-IN')}), balance before dispatch`,
  };
}

/** Totals for an order: items + design charges + shipping + GST. */
export function orderTotals(lines, shippingAmount, settings) {
  const items = round2(lines.reduce((s, l) => s + l.per_piece * l.qty, 0));
  const design = round2(lines.reduce((s, l) => s + l.design_charge, 0));
  const tax = settings.tax || {};
  const pct = Number(tax.gst_percent || 0);
  const taxable = items + design + (tax.apply_on_shipping ? shippingAmount : 0);
  let gst;
  let total;
  if (tax.prices_include_gst) {
    gst = round2(taxable - taxable / (1 + pct / 100));
    total = round2(items + design + shippingAmount);
  } else {
    gst = round2((taxable * pct) / 100);
    total = round2(items + design + shippingAmount + gst);
  }
  return { subtotal: items, design_charges: design, shipping: round2(shippingAmount), gst, total };
}

export const inr = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
