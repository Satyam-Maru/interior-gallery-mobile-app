import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { LOGO_BASE64 } from '../../constants/logoBase64';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function esc(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  // Convert to IST (+05:30)
  const ist = new Date(d.getTime() + (5 * 60 + 30) * 60 * 1000);
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const mon = MONTH_SHORT[ist.getUTCMonth()];
  const yr = String(ist.getUTCFullYear()).slice(-2);
  return `${day}-${mon}-${yr}`;
}

function fmtAmt(val: number): string {
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtQty(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Number.isInteger(val) ? String(val) : val.toFixed(2);
}

function formatProductSize(size?: string | null): string {
  if (!size) return '—';
  const trimmed = String(size).trim();
  if (!trimmed) return '—';
  if (trimmed.includes(',')) {
    const parts = trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.join(' x ');
  }
  return trimmed;
}

function formatPaymentMode(mode?: string | null): string {
  const m = (mode || '').toLowerCase().trim();
  if (m === 'upi') return 'UPI';
  if (m === 'cheque') return 'Cheque';
  if (m === 'bank_transfer' || m === 'bank transfer') return 'Bank Transfer';
  if (m === 'online') return 'Online';
  return 'Cash';
}

// ─────────────────────────────────────────────────────────────────────────────
// Indian Rupees Number-to-Words
// ─────────────────────────────────────────────────────────────────────────────

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return `${TENS[ten]}${one ? ` ${ONES[one]}` : ''}`;
}

function threeDigitsToWords(n: number): string {
  if (n === 0) return '';
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(' ');
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  let n = Math.floor(Math.abs(num));
  const parts: string[] = [];

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);

  const lakh = Math.floor(n / 100000);
  n %= 100000;
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);

  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);

  if (n > 0) parts.push(threeDigitsToWords(n));

  return parts.join(' ').trim();
}

function amountToIndianWords(amount: number): string {
  const safe = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const roundedPaise = Math.round(safe * 100);
  const rupees = Math.floor(roundedPaise / 100);
  const paise = roundedPaise % 100;

  if (rupees === 0 && paise === 0) {
    return 'Rupees Zero Only';
  }

  const parts: string[] = [];
  if (rupees > 0) {
    parts.push(`Rupees ${integerToIndianWords(rupees)}`);
  } else {
    parts.push('Rupees');
  }
  if (paise > 0) {
    parts.push(`${rupees > 0 ? 'and ' : ''}${twoDigitsToWords(paise)} Paise`);
  }
  return `${parts.join(' ')} Only`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Document metadata helpers
// ─────────────────────────────────────────────────────────────────────────────

function getDocTitle(type: string, isGst: boolean): string {
  switch (type) {
    case 'sell':
      return isGst ? 'TAX INVOICE' : 'INVOICE';
    case 'purchase':
      return isGst ? 'PURCHASE INVOICE' : 'PURCHASE BILL';
    case 'sell_return':
      return 'CREDIT NOTE';
    case 'purchase_return':
      return 'DEBIT NOTE';
    default:
      return 'INVOICE';
  }
}

function getTypeLabel(type: string): string {
  switch (type) {
    case 'sell':
      return 'Sales';
    case 'purchase':
      return 'Purchase';
    case 'sell_return':
      return 'Sell Return';
    case 'purchase_return':
      return 'Purchase Return';
    default:
      return type;
  }
}

function getPartySectionLabel(type: string): string {
  if (type === 'purchase' || type === 'purchase_return') {
    return 'Supplier (Bill from)';
  }
  return 'Buyer (Bill to)';
}

// ─────────────────────────────────────────────────────────────────────────────
// HTML template — Tally-style Invoice matching bill.pdf (no bank details)
// ─────────────────────────────────────────────────────────────────────────────

function buildHTML(bill: any): string {
  const isEstimate = Boolean(bill.is_estimate);
  const isGst = Boolean(bill.is_gst_bill);
  const docTitle = isEstimate ? 'ESTIMATE' : getDocTitle(bill.type, isGst);
  const partyName = bill.parties?.name || bill.entities?.name || '—';
  const billNumber = bill.company_bill_no ?? bill.id;
  const invoiceDisplay = bill.invoice_number
    ? `${bill.invoice_number}`
    : (isEstimate ? `EST-${billNumber}` : `#${billNumber}`);

  const items: any[] = bill.bill_items || [];
  const grossTotal = Number(bill.total_amount || 0);
  const activeDiscounts: number[] = (bill.discounts || [])
    .map((d: any) => parseFloat(d) || 0)
    .filter((d: number) => d > 0);

  let runningAfterDiscount = grossTotal;
  const discountRows = activeDiscounts.map((pct, idx) => {
    const discAmt = runningAfterDiscount * (pct / 100);
    runningAfterDiscount -= discAmt;
    const label = activeDiscounts.length > 1
      ? `Less: Discount ${idx + 1}`
      : 'Less: Discount';
    return { label, pct, amount: discAmt };
  });

  const taxableValue = runningAfterDiscount;
  const cgstPct = isGst ? Number(bill.cgst_percent || 0) : 0;
  const sgstPct = isGst ? Number(bill.sgst_percent || 0) : 0;
  const cgstAmt = isGst ? taxableValue * (cgstPct / 100) : 0;
  const sgstAmt = isGst ? taxableValue * (sgstPct / 100) : 0;
  const totalTaxAmt = cgstAmt + sgstAmt;
  const freightAmt = Number(bill.freight_charges || 0);
  const roundOffAmt = Number(bill.round_off || 0);
  const netAmount = Number(bill.net_amount || 0);
  const totalReturned = Number(bill.total_returned || 0);
  const adjustedNetAmount = totalReturned > 0
    ? Number(bill.adjusted_net_amount ?? Math.max(0, netAmount - totalReturned))
    : netAmount;

  const totalPaid = Number(bill.total_paid || 0);
  const outstanding = Number(bill.outstanding ?? Math.max(0, adjustedNetAmount - totalPaid));
  const payments: any[] = bill.payments || [];

  let paymentStatus = 'Unpaid';
  if (outstanding <= 0.01 && adjustedNetAmount > 0) {
    paymentStatus = 'Paid';
  } else if (totalPaid > 0) {
    paymentStatus = 'Partial';
  } else if (adjustedNetAmount <= 0.01) {
    paymentStatus = 'Settled';
  }

  // Group quantity by unit for the total row
  const unitSet = new Set(
    items.map((it) => (it.products?.unit ? String(it.products.unit).trim() : '')).filter(Boolean)
  );
  const totalQty = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const singleUnit = unitSet.size === 1 ? ` ${Array.from(unitSet)[0]}` : '';

  const itemRowsHTML = items.length > 0
    ? items.map((item, idx) => {
        const name = item.products?.name || `Product #${item.product_id}`;
        const code = item.products?.code ? ` (${item.products.code})` : '';
        const size = formatProductSize(item.products?.size);
        const unit = item.products?.unit ? ` ${String(item.products.unit).trim()}` : '';
        const qty = Number(item.quantity || 0);
        const rate = Number(item.price || 0);
        const subTotal = Number(item.sub_total || qty * rate);

        return `
          <tr class="item-row">
            <td class="col-sl c">${idx + 1}</td>
            <td class="col-desc">
              <span class="item-name">${esc(name)}${esc(code)}</span>
            </td>
            <td class="col-size c">${esc(size)}</td>
            <td class="col-qty r"><b>${esc(fmtQty(qty))}${esc(unit)}</b></td>
            <td class="col-rate r">${fmtAmt(rate)}</td>
            <td class="col-amt r"><b>${fmtAmt(subTotal)}</b></td>
          </tr>
        `;
      }).join('')
    : `
      <tr class="item-row">
        <td class="col-sl c">—</td>
        <td class="col-desc" colspan="5" style="text-align:center;color:#666;">No line items</td>
      </tr>
    `;

  const hasExtraRows = discountRows.length > 0 || freightAmt > 0 || (isGst && totalTaxAmt > 0) || roundOffAmt !== 0;

  const extraRowsHTML = `
    ${hasExtraRows && (discountRows.length > 0 || isGst || freightAmt > 0 || roundOffAmt !== 0) ? `
      <tr class="sub-row">
        <td class="col-sl"></td>
        <td class="col-desc r" colspan="4" style="color:#444;">Sub Total</td>
        <td class="col-amt r">${fmtAmt(grossTotal)}</td>
      </tr>
    ` : ''}
    ${discountRows.map((d) => `
      <tr class="sub-row">
        <td class="col-sl"></td>
        <td class="col-desc r" colspan="3">${esc(d.label)}</td>
        <td class="col-rate r">${d.pct}%</td>
        <td class="col-amt r">- ${fmtAmt(d.amount)}</td>
      </tr>
    `).join('')}
    ${isGst && cgstPct > 0 ? `
      <tr class="sub-row">
        <td class="col-sl"></td>
        <td class="col-desc r" colspan="3"><b>CGST @ ${cgstPct}%</b></td>
        <td class="col-rate r">${cgstPct}%</td>
        <td class="col-amt r"><b>${fmtAmt(cgstAmt)}</b></td>
      </tr>
    ` : ''}
    ${isGst && sgstPct > 0 ? `
      <tr class="sub-row">
        <td class="col-sl"></td>
        <td class="col-desc r" colspan="3"><b>SGST @ ${sgstPct}%</b></td>
        <td class="col-rate r">${sgstPct}%</td>
        <td class="col-amt r"><b>${fmtAmt(sgstAmt)}</b></td>
      </tr>
    ` : ''}
    ${freightAmt > 0 ? `
      <tr class="sub-row">
        <td class="col-sl"></td>
        <td class="col-desc r" colspan="4">Freight Charges</td>
        <td class="col-amt r">${fmtAmt(freightAmt)}</td>
      </tr>
    ` : ''}
    ${roundOffAmt !== 0 ? `
      <tr class="sub-row">
        <td class="col-sl"></td>
        <td class="col-desc r" colspan="4">Round Off</td>
        <td class="col-amt r">${roundOffAmt < 0 ? `- ${fmtAmt(Math.abs(roundOffAmt))}` : fmtAmt(roundOffAmt)}</td>
      </tr>
    ` : ''}
  `;

  const returnsRowsHTML = totalReturned > 0 ? `
    <tr class="sub-row">
      <td class="col-sl"></td>
      <td class="col-desc r" colspan="4">Less: Returns Applied</td>
      <td class="col-amt r">- ${fmtAmt(totalReturned)}</td>
    </tr>
    <tr class="total-row">
      <td class="col-sl"></td>
      <td class="col-desc r" colspan="4">Adjusted Bill Amount</td>
      <td class="col-amt r"><b>&#8377; ${fmtAmt(adjustedNetAmount)}</b></td>
    </tr>
  ` : '';

  const taxSummaryHTML = isGst && totalTaxAmt > 0 ? `
    <table class="tax-table">
      <thead>
        <tr>
          <th rowspan="2" class="r" style="width:28%;">Taxable Value</th>
          <th colspan="2" class="c" style="width:26%;">CGST</th>
          <th colspan="2" class="c" style="width:26%;">SGST/UTGST</th>
          <th rowspan="2" class="r" style="width:20%;">Total Tax Amount</th>
        </tr>
        <tr>
          <th class="c">Rate</th>
          <th class="r">Amount</th>
          <th class="c">Rate</th>
          <th class="r">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="r">${fmtAmt(taxableValue)}</td>
          <td class="c">${cgstPct}%</td>
          <td class="r">${fmtAmt(cgstAmt)}</td>
          <td class="c">${sgstPct}%</td>
          <td class="r">${fmtAmt(sgstAmt)}</td>
          <td class="r">${fmtAmt(totalTaxAmt)}</td>
        </tr>
        <tr class="tax-total-row">
          <td class="r"><b>Total: &nbsp; ${fmtAmt(taxableValue)}</b></td>
          <td></td>
          <td class="r"><b>${fmtAmt(cgstAmt)}</b></td>
          <td></td>
          <td class="r"><b>${fmtAmt(sgstAmt)}</b></td>
          <td class="r"><b>${fmtAmt(totalTaxAmt)}</b></td>
        </tr>
      </tbody>
    </table>
    <div class="tax-words-bar">
      Tax Amount (in words) : <b>${esc(amountToIndianWords(totalTaxAmt))}</b>
    </div>
  ` : '';

  const paymentsHTML = isEstimate ? '' : `
    <div class="payment-summary-box">
      <div class="payment-summary-row">
        <span>
          ${outstanding > 0.01
            ? `<b>Balance Outstanding:</b> <b>&#8377; ${fmtAmt(outstanding)}</b>`
            : `<b>Status:</b> <b>Fully Paid</b>`}
        </span>
      </div>
      ${payments.length > 0 ? `
        <div class="payment-history-list">
          ${payments.map((p) =>
            `<span>&bull; &#8377; ${fmtAmt(Number(p.amount || 0))} (${esc(formatPaymentMode(p.mode))} on ${esc(fmtDate(p.paid_at))}${p.note ? ` - ${esc(p.note)}` : ''})</span>`
          ).join(' &nbsp; ')}
        </div>
      ` : ''}
    </div>
  `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(docTitle)} - ${esc(invoiceDisplay)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 9.5pt;
      color: #000;
      background: #fff;
      padding: 18px 22px;
      line-height: 1.35;
    }

    .doc-title {
      text-align: center;
      font-size: 12pt;
      font-weight: bold;
      letter-spacing: 0.8px;
      margin-bottom: 6px;
      text-transform: uppercase;
    }

    .invoice-frame {
      width: 100%;
      border: 1px solid #000;
    }

    /* ── Top Split Section ── */
    .top-grid {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .seller-box {
      width: 52%;
      padding: 7px 9px;
      border-right: 1px solid #000;
      border-bottom: 1px solid #000;
      vertical-align: top;
    }
    .seller-brand {
      display: flex;
      align-items: center;
      gap: 9px;
      margin-bottom: 4px;
    }
    .seller-logo {
      width: 42px;
      height: 42px;
      border-radius: 5px;
      object-fit: cover;
      border: 1px solid #ddd;
    }
    .seller-name {
      font-size: 12pt;
      font-weight: bold;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }
    .seller-details {
      font-size: 8.8pt;
      line-height: 1.35;
      color: #111;
    }

    .buyer-box {
      width: 52%;
      padding: 7px 9px;
      border-right: 1px solid #000;
      vertical-align: top;
    }
    .box-label {
      font-size: 8.2pt;
      color: #333;
      margin-bottom: 2px;
    }
    .buyer-name {
      font-size: 10.5pt;
      font-weight: bold;
    }

    .meta-cell {
      width: 24%;
      border-bottom: 1px solid #000;
      padding: 5px 7px;
      vertical-align: top;
    }
    .meta-left {
      border-right: 1px solid #000;
    }
    .meta-last-row {
      border-bottom: none;
    }
    .meta-label {
      font-size: 8pt;
      color: #333;
      display: block;
      margin-bottom: 2px;
    }
    .meta-val {
      font-size: 9.2pt;
      font-weight: bold;
      word-break: break-word;
    }

    /* ── Items Table ── */
    .items-table {
      width: 100%;
      border-collapse: collapse;
      border-top: 1px solid #000;
    }
    .items-table th {
      border-bottom: 1px solid #000;
      border-right: 1px solid #000;
      padding: 5px 6px;
      font-size: 8.8pt;
      font-weight: bold;
      background: #fafafa;
      text-align: left;
    }
    .items-table th:last-child,
    .items-table td:last-child {
      border-right: none;
    }
    .items-table td {
      border-right: 1px solid #000;
      padding: 5px 6px;
      vertical-align: top;
      font-size: 9pt;
    }

    .item-row td {
      padding-top: 6px;
      padding-bottom: 6px;
    }
    .item-name {
      font-weight: bold;
    }
    .sub-row td {
      padding-top: 3px;
      padding-bottom: 3px;
      border-top: 1px solid #e5e5e5;
      font-size: 8.8pt;
    }
    .total-row td {
      border-top: 1px solid #000;
      border-bottom: 1px solid #000;
      padding: 6px;
      font-size: 9.5pt;
      background: #fafafa;
    }

    .col-sl   { width: 6%; }
    .col-desc { width: 39%; }
    .col-size { width: 15%; }
    .col-qty  { width: 13%; }
    .col-rate { width: 12%; }
    .col-amt  { width: 15%; }

    .c { text-align: center !important; }
    .r { text-align: right !important; }

    /* ── Amount in Words ── */
    .words-box {
      padding: 6px 8px;
      border-bottom: 1px solid #000;
    }
    .words-header {
      display: flex;
      justify-content: space-between;
      font-size: 8.2pt;
      color: #333;
      margin-bottom: 2px;
    }
    .words-value {
      font-size: 9.5pt;
      font-weight: bold;
    }

    /* ── Tax Summary Table ── */
    .tax-table {
      width: 100%;
      border-collapse: collapse;
    }
    .tax-table th,
    .tax-table td {
      border-right: 1px solid #000;
      border-bottom: 1px solid #000;
      padding: 4px 6px;
      font-size: 8.5pt;
    }
    .tax-table th:last-child,
    .tax-table td:last-child {
      border-right: none;
    }
    .tax-table th {
      background: #fafafa;
      font-weight: bold;
    }
    .tax-words-bar {
      padding: 5px 8px;
      font-size: 8.8pt;
      border-bottom: 1px solid #000;
    }

    /* ── Payment Summary ── */
    .payment-summary-box {
      padding: 6px 8px;
      border-bottom: 1px solid #000;
      background: #fcfcfc;
      font-size: 8.8pt;
    }
    .payment-summary-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .payment-history-list {
      margin-top: 3px;
      font-size: 8pt;
      color: #333;
      line-height: 1.4;
    }

    /* ── Footer / Declaration ── */
    .declaration-box {
      padding: 6px 8px;
      font-size: 8.5pt;
      line-height: 1.4;
    }
    .pan-line {
      margin-bottom: 4px;
    }

    .computer-note {
      text-align: center;
      font-size: 8.2pt;
      color: #333;
      margin-top: 6px;
    }

    @media print {
      body { padding: 8px 10px; }
    }
  </style>
</head>
<body>

  <div class="doc-title">${esc(docTitle)}</div>

  <div class="invoice-frame">
    <!-- Header Grid -->
    <table class="top-grid">
      <tbody>
        <tr>
          <td class="seller-box" rowspan="2">
            <div class="seller-brand">
              <img src="${LOGO_BASE64}" class="seller-logo" alt="Interior Gallery" />
              <div class="seller-name">INTERIOR GALLERY</div>
            </div>
            <div class="seller-details">
              Property No.1537, Railway Station Road<br/>
              City Survey No.4204, Ward No.2, Railway Station Godown<br/>
              Anjar - Kachchh, Gujarat 370110
              ${isGst ? `<br/>GSTIN/UIN: <b>24AMCPM7366F1Z1</b><br/>State Name : Other Territory, Code : 97` : ''}
            </div>
          </td>
          <td class="meta-cell meta-left">
            <span class="meta-label">${isEstimate ? 'Estimate No.' : (bill.invoice_number ? 'Invoice No.' : 'Bill No.')}</span>
            <span class="meta-val">${esc(invoiceDisplay)}</span>
          </td>
          <td class="meta-cell">
            <span class="meta-label">Dated</span>
            <span class="meta-val">${esc(fmtDate(bill.bill_date))}</span>
          </td>
        </tr>
        <tr>
          <td class="meta-cell meta-left">
            <span class="meta-label">${isEstimate ? 'Document Type' : 'Bill ID / Type'}</span>
            <span class="meta-val">${isEstimate ? `Estimate &bull; ${esc(getTypeLabel(bill.type))}` : `#${esc(billNumber)} &bull; ${esc(getTypeLabel(bill.type))}`}</span>
          </td>
          <td class="meta-cell">
            <span class="meta-label">Mode/Terms of Payment</span>
            <span class="meta-val">${esc(isEstimate ? 'Estimate' : paymentStatus)}</span>
          </td>
        </tr>
        <tr>
          <td class="buyer-box"${bill.note ? ' rowspan="2"' : ''}>
            <div class="box-label">${esc(getPartySectionLabel(bill.type))}</div>
            <div class="buyer-name">${esc(partyName)}</div>
          </td>
          <td class="meta-cell meta-left${bill.note ? '' : ' meta-last-row'}">
            <span class="meta-label">Reference No.</span>
            <span class="meta-val">${bill.original_bill_id ? `Orig. Bill #${esc(bill.original_bill_id)}` : '—'}</span>
          </td>
          <td class="meta-cell${bill.note ? '' : ' meta-last-row'}">
            <span class="meta-label">Total Items</span>
            <span class="meta-val">${items.length}</span>
          </td>
        </tr>
        ${bill.note ? `
        <tr>
          <td class="meta-cell meta-last-row" colspan="2" style="width:48%;">
            <span class="meta-label">Note / Remarks</span>
            <span class="meta-val" style="font-weight:normal;">${esc(bill.note)}</span>
          </td>
        </tr>
        ` : ''}
      </tbody>
    </table>

    <!-- Line Items Table -->
    <table class="items-table">
      <thead>
        <tr>
          <th class="col-sl c">Sl No.</th>
          <th class="col-desc">Description of Goods</th>
          <th class="col-size c">Size</th>
          <th class="col-qty r">Quantity</th>
          <th class="col-rate r">Rate</th>
          <th class="col-amt r">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHTML}
        ${extraRowsHTML}
        <tr class="total-row">
          <td class="col-sl"></td>
          <td class="col-desc r" colspan="2"><b>${totalReturned > 0 ? 'Original Total' : 'Total'}</b></td>
          <td class="col-qty r"><b>${esc(fmtQty(totalQty))}${esc(singleUnit)}</b></td>
          <td class="col-rate"></td>
          <td class="col-amt r"><b>&#8377; ${fmtAmt(netAmount)}</b></td>
        </tr>
        ${returnsRowsHTML}
      </tbody>
    </table>

    <!-- Amount in Words -->
    <div class="words-box">
      <div class="words-header">
        <span>Amount Chargeable (in words)</span>
        <span><i>E. &amp; O.E</i></span>
      </div>
      <div class="words-value">${esc(amountToIndianWords(adjustedNetAmount))}</div>
    </div>

    <!-- GST Tax Summary (when GST bill) -->
    ${taxSummaryHTML}

    <!-- Payment Summary -->
    ${paymentsHTML}

    <!-- Declaration (No Bank Details) -->
    <div class="declaration-box">
      ${isGst ? `<div class="pan-line">Company's PAN &nbsp;&nbsp; : &nbsp; <b>AMCPM7366F</b></div>` : ''}
      <div><u>Declaration</u></div>
      <div>${isEstimate
        ? 'We declare that this estimate shows the estimated price of the goods described and does not constitute a final tax invoice or ledger entry.'
        : `We declare that this ${isGst ? 'invoice' : 'bill'} shows the actual price of the goods described and that all particulars are true and correct.`}</div>
    </div>
  </div>

  <div class="computer-note">This is a Computer Generated ${isEstimate ? 'Estimate' : (isGst ? 'Invoice' : 'Bill')}</div>

</body>
</html>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Export function — call this from HistoryScreen
// ─────────────────────────────────────────────────────────────────────────────

export async function exportBillPDF(bill: any): Promise<void> {
  const html = buildHTML(bill);

  // Request base64 so we write directly into the app's scoped directory.
  // In Expo Go, Print.printToFileAsync writes to the host app's unscoped cacheDir,
  // which Sharing.shareAsync and FileSystem.copyAsync are not allowed to read.
  const { uri, base64 } = await Print.printToFileAsync({
    html,
    base64: true,
  });

  const billRef = bill.invoice_number
    ? `${bill.invoice_number}`
    : (bill.is_estimate ? `Estimate_${bill.company_bill_no ?? bill.id}` : `Bill_${bill.company_bill_no ?? bill.id}`);
  const fileTitle = String(billRef).trim();
  const safeFileName = `${fileTitle.replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`;
  const targetDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  const targetUri = `${targetDir}${safeFileName}`;

  let shareUri = uri;
  if (base64 && targetDir) {
    await FileSystem.writeAsStringAsync(targetUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    shareUri = targetUri;
  } else if (targetDir) {
    try {
      const existing = await FileSystem.getInfoAsync(targetUri);
      if (existing.exists) {
        await FileSystem.deleteAsync(targetUri, { idempotent: true });
      }
      await FileSystem.copyAsync({ from: uri, to: targetUri });
      shareUri = targetUri;
    } catch (e) {
      console.warn('Could not copy PDF with custom name, using default uri:', e);
    }
  }

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(shareUri, {
      mimeType: 'application/pdf',
      dialogTitle: fileTitle,
      UTI: 'com.adobe.pdf',
    });
  } else {
    throw new Error('Sharing is not available on this device');
  }
}
