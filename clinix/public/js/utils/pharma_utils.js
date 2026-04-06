/**
 * pharma_core/public/js/utils/pharma_utils.js
 * =============================================
 * Shared JavaScript brain for the entire Pharma ERP.
 * Loaded globally via hooks.py app_include_js.
 *
 * Covers:
 *  - Drug search & barcode scanner detection
 *  - FEFO batch selector UI
 *  - Cart management helpers
 *  - Prescription validation calls
 *  - Drug interaction warnings
 *  - MRP & discount enforcement
 *  - Payment mode logic
 *  - Receipt printing
 *  - Toast/notification helpers
 *  - Formatting utilities
 */

window.PharmaUtils = (function () {

  // ─── CONFIG ───────────────────────────────────────────────────────────────

  const PAYMENT_MODES   = ["Cash", "M-Pesa", "Insurance", "Credit"];
  const CONTROLLED_MARK = "⚠️ Controlled";
  const RX_MARK         = "Rx";

  // ─── DRUG SEARCH ──────────────────────────────────────────────────────────

  /**
   * Searches Drug Master via the API.
   * @param {string} query  - name, code, or barcode
   * @param {string} warehouse
   * @returns {Promise<Array>}
   */
  async function searchDrug(query, warehouse) {
    const r = await frappe.call({
      method:  "pharma_core.api.pos_api.search_drug",
      args:    { query, warehouse },
      freeze:  false,
    });
    return r.message || [];
  }

  /**
   * Barcode scanner detection.
   * Scanners fire characters very fast (< threshold ms between keystrokes).
   * Returns a handler factory that distinguishes typing from scanning.
   *
   * Usage:
   *   const scanner = PharmaUtils.createScannerHandler(300, onScan);
   *   input.addEventListener("keydown", scanner.onKeyDown);
   */
  function createScannerHandler(thresholdMs, onScan) {
    let buffer      = "";
    let lastKeyTime = 0;

    function onKeyDown(e) {
      const now   = Date.now();
      const delta = now - lastKeyTime;
      lastKeyTime = now;

      if (e.key === "Enter") {
        if (buffer.length >= 3) onScan(buffer.trim());
        buffer = "";
        return;
      }

      // Fast keystrokes = scanner
      if (delta < thresholdMs && buffer.length > 0) {
        buffer += e.key;
      } else if (buffer.length === 0) {
        buffer += e.key;  // start accumulating
      } else {
        // Too slow — probably manual typing; reset buffer
        buffer = e.key;
      }
    }

    return { onKeyDown };
  }

  // ─── FEFO BATCH SELECTOR ──────────────────────────────────────────────────

  /**
   * Fetches available batches for a drug in FEFO order.
   * @returns {Promise<Array>} [{batch_no, expiry_date, available_qty}]
   */
  async function fetchFefo(drug_code, warehouse) {
    const r = await frappe.call({
      method: "pharma_core.api.pos_api.get_fefo_batches",
      args:   { drug_code, warehouse },
    });
    return r.message || [];
  }

  /**
   * Shows a dialog to let the pharmacist pick a batch manually.
   * Defaults to FEFO suggestion. Resolves with selected batch info.
   * @returns {Promise<{batch_no, expiry_date, available_qty}>}
   */
  function showBatchDialog(drug_name, batches) {
    return new Promise((resolve, reject) => {
      if (!batches || batches.length === 0) {
        frappe.throw(__("No available batches for {0}", [drug_name]));
        return reject();
      }

      // Auto-select if only one batch
      if (batches.length === 1) {
        resolve(batches[0]);
        return;
      }

      const rows = batches.map((b, i) => `
        <tr class="${i === 0 ? "table-success" : ""}" style="cursor:pointer"
            data-idx="${i}">
          <td>${b.batch_no}</td>
          <td>${b.expiry_date || "N/A"}</td>
          <td>${fmtQty(b.available_qty)}</td>
          <td>${i === 0 ? '<span class="badge badge-success">FEFO</span>' : ""}</td>
        </tr>`).join("");

      const d = new frappe.ui.Dialog({
        title:  __("Select Batch — {0}", [drug_name]),
        size:   "large",
        fields: [{
          fieldtype: "HTML",
          options: `
            <p class="text-muted small">Batches are sorted by earliest expiry (FEFO). 
            Click a row to select.</p>
            <table class="table table-bordered table-hover table-sm">
              <thead>
                <tr>
                  <th>Batch No</th><th>Expiry Date</th>
                  <th>Available Qty</th><th></th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>`
        }]
      });

      d.$wrapper.find("tbody tr").on("click", function () {
        const idx   = parseInt($(this).data("idx"));
        const batch = batches[idx];
        d.hide();
        resolve(batch);
      });

      d.show();
    });
  }

  // ─── DRUG INTERACTION WARNING ─────────────────────────────────────────────

  /**
   * Checks drug interactions for the current cart.
   * Calls backend and shows a warning dialog if any found.
   * @param {string[]} drug_codes
   * @returns {Promise<boolean>} true = proceed, false = aborted
   */
  async function checkInteractions(drug_codes) {
    if (drug_codes.length < 2) return true;

    const r = await frappe.call({
      method: "pharma_core.api.pos_api.check_drug_interactions",
      args:   { drug_codes },
    });

    const warnings = r.message || [];
    if (!warnings.length) return true;

    return new Promise((resolve) => {
      const rows = warnings.map(w => `
        <tr class="${w.severity === "danger" ? "table-danger" : "table-warning"}">
          <td>${w.drug1}</td>
          <td>${w.drug2}</td>
          <td><strong>${w.interaction_type}</strong></td>
          <td>${w.clinical_notes || ""}</td>
        </tr>`).join("");

      const hasDanger = warnings.some(w => w.severity === "danger");

      frappe.confirm(
        `<div>
          <p class="text-danger font-weight-bold">
            ⚠️ Drug Interaction${hasDanger ? " — CONTRAINDICATED" : ""} Alert
          </p>
          <table class="table table-sm table-bordered">
            <thead>
              <tr><th>Drug A</th><th>Drug B</th>
                  <th>Type</th><th>Notes</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <p>${hasDanger
            ? "These drugs are <strong>contraindicated</strong>. Proceeding is highly discouraged."
            : "Review with the prescriber before dispensing."}</p>
        </div>`,
        () => resolve(true),
        () => resolve(false)
      );
    });
  }

  // ─── PRESCRIPTION VALIDATION ──────────────────────────────────────────────

  /**
   * Validates prescription on backend and returns prescription details.
   * @param {string} rx_ref
   * @param {string|null} drug_code  optional single drug check
   */
  async function validatePrescription(rx_ref, drug_code = null) {
    const r = await frappe.call({
      method: "pharma_core.api.pos_api.validate_prescription",
      args:   { rx_ref, drug_code },
    });
    return r.message;
  }

  // ─── CART TOTALS ──────────────────────────────────────────────────────────

  /**
   * Recomputes cart totals client-side (fast, no round-trip).
   * @param {Array} items  - [{rate, qty, tax_amount, amount}]
   * @param {number} discount_pct
   * @returns {{subtotal, discount_amt, total_tax, grand_total}}
   */
  function computeCartTotals(items, discount_pct = 0) {
    let subtotal  = 0;
    let total_tax = 0;

    items.forEach(item => {
      subtotal  += flt(item.amount);
      total_tax += flt(item.tax_amount);
    });

    const disc_amt    = flt((subtotal * flt(discount_pct)) / 100, 2);
    const grand_total = flt(subtotal - disc_amt + total_tax, 2);

    return {
      subtotal:     round2(subtotal),
      discount_amt: disc_amt,
      total_tax:    round2(total_tax),
      grand_total,
    };
  }

  /**
   * Computes change amount for cash payments.
   */
  function computeChange(tendered, grand_total) {
    const change = flt(tendered) - flt(grand_total);
    return change >= 0 ? round2(change) : 0;
  }

  // ─── MRP ENFORCEMENT ──────────────────────────────────────────────────────

  function enforceMrp(rate, mrp, drug_name) {
    if (mrp && flt(rate) > flt(mrp)) {
      frappe.show_alert({
        message: __("Rate {0} exceeds MRP {1} for {2}", [
          fmtCurrency(rate), fmtCurrency(mrp), drug_name
        ]),
        indicator: "red"
      });
      return false;
    }
    return true;
  }

  // ─── PAYMENT MODE UI HELPERS ──────────────────────────────────────────────

  /**
   * Returns which extra fields to show for each payment mode.
   */
  function getPaymentModeFields(mode) {
    return {
      Cash:      ["tendered_amt", "change_amt"],
      "M-Pesa":  ["mpesa_code"],
      Insurance: ["insurance_ref"],
      Credit:    [],
    }[mode] || [];
  }

  // ─── RECEIPT PRINTING ─────────────────────────────────────────────────────

  /**
   * Fetches receipt data and opens a print-ready window.
   * @param {string} pos_sale_name
   */
  async function printReceipt(pos_sale_name) {
    const r = await frappe.call({
      method: "pharma_core.api.pos_api.get_receipt_data",
      args:   { pos_sale_name },
    });
    const data = r.message;
    if (!data) return;
    openReceiptWindow(data);
  }

  function openReceiptWindow(data) {
    const itemRows = data.items.map(i => `
      <tr>
        <td>${i.drug_name} (${i.batch_no})<br>
          <small class="text-muted">Exp: ${i.expiry_date}</small></td>
        <td class="text-right">${i.qty}</td>
        <td class="text-right">${fmtCurrency(i.rate)}</td>
        <td class="text-right">${fmtCurrency(i.amount)}</td>
      </tr>`).join("");

    const html = `
<!DOCTYPE html><html>
<head>
  <meta charset="UTF-8">
  <title>Receipt ${data.sale_no}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Courier New', monospace; font-size: 12px;
           width: 80mm; margin: 0 auto; padding: 8px; }
    h2 { text-align: center; font-size: 14px; margin: 0; }
    .center { text-align: center; }
    .divider { border-top: 1px dashed #333; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 2px 0; }
    .text-right { text-align: right; }
    .total-row { font-weight: bold; }
    .footer { text-align: center; margin-top: 8px;
              font-size: 11px; color: #555; }
    @media print { @page { margin: 0; size: 80mm auto; } }
  </style>
</head>
<body>
  <h2>${data.header || "Pharma Rx"}</h2>
  <div class="center">${data.date} ${data.time}</div>
  <div class="center">Sale: <strong>${data.sale_no}</strong></div>
  ${data.rx_ref ? `<div class="center">Rx: ${data.rx_ref}</div>` : ""}
  <div class="divider"></div>
  <table>
    <thead>
      <tr>
        <td><b>Item</b></td>
        <td class="text-right"><b>Qty</b></td>
        <td class="text-right"><b>Rate</b></td>
        <td class="text-right"><b>Amt</b></td>
      </tr>
    </thead>
    <tbody>${itemRows}</tbody>
  </table>
  <div class="divider"></div>
  <table>
    <tr><td>Subtotal</td>
        <td class="text-right">${fmtCurrency(data.subtotal)}</td></tr>
    ${data.discount_pct ? `<tr><td>Discount (${data.discount_pct}%)</td>
        <td class="text-right">-${fmtCurrency(data.discount_amt)}</td></tr>` : ""}
    <tr><td>Tax</td>
        <td class="text-right">${fmtCurrency(data.total_tax)}</td></tr>
    <tr class="total-row"><td>TOTAL</td>
        <td class="text-right">${fmtCurrency(data.grand_total)}</td></tr>
    ${data.tendered_amt ? `
    <tr><td>Tendered</td>
        <td class="text-right">${fmtCurrency(data.tendered_amt)}</td></tr>
    <tr><td>Change</td>
        <td class="text-right">${fmtCurrency(data.change_amt)}</td></tr>` : ""}
    ${data.mpesa_code ? `
    <tr><td colspan="2">M-Pesa: <strong>${data.mpesa_code}</strong></td></tr>` : ""}
  </table>
  <div class="divider"></div>
  <div class="footer">
    Cashier: ${data.cashier}<br>
    ${data.footer || "Thank you for choosing us!"}
  </div>
  <script>window.onload = () => { window.print(); window.close(); }<\/script>
</body></html>`;

    const w = window.open("", "_blank", "width=400,height=600");
    w.document.write(html);
    w.document.close();
  }

  // ─── FORMATTING HELPERS ───────────────────────────────────────────────────

  function flt(val, precision = 6) {
    return parseFloat((parseFloat(val) || 0).toFixed(precision));
  }

  function round2(val) {
    return Math.round(flt(val) * 100) / 100;
  }

  function fmtCurrency(val) {
    return (parseFloat(val) || 0).toLocaleString("en-KE", {
      style:    "currency",
      currency: "KES",
      minimumFractionDigits: 2,
    });
  }

  function fmtQty(val) {
    return (parseFloat(val) || 0).toFixed(2);
  }

  function fmtDate(dateStr) {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-KE");
  }

  function daysUntilExpiry(expiryDateStr) {
    if (!expiryDateStr) return null;
    const today  = new Date(); today.setHours(0, 0, 0, 0);
    const expiry = new Date(expiryDateStr);
    return Math.floor((expiry - today) / 86400000);
  }

  function expiryBadge(expiryDateStr) {
    const days = daysUntilExpiry(expiryDateStr);
    if (days === null) return "";
    if (days < 0)   return `<span class="badge badge-danger">Expired</span>`;
    if (days <= 30) return `<span class="badge badge-danger">${days}d left</span>`;
    if (days <= 60) return `<span class="badge badge-warning">${days}d left</span>`;
    return `<span class="badge badge-success">${days}d left</span>`;
  }

  // ─── TOAST HELPERS ────────────────────────────────────────────────────────

  function toast(message, type = "blue") {
    frappe.show_alert({ message, indicator: type });
  }

  function toastSuccess(msg) { toast(msg, "green"); }
  function toastError(msg)   { toast(msg, "red"); }
  function toastWarn(msg)    { toast(msg, "orange"); }

  // ─── DOCTYPE FORM HELPERS ─────────────────────────────────────────────────

  /**
   * Sets a field value on a child table row and refreshes the form.
   */
  function setChildValue(frm, table, row_name, fieldname, value) {
    const row = frm.fields_dict[table].grid.get_row(row_name);
    if (row) {
      frappe.model.set_value(row.doctype, row.name, fieldname, value);
    }
  }

  /**
   * Toggles field visibility based on a condition.
   */
  function toggleField(frm, fieldname, condition) {
    frm.set_df_property(fieldname, "hidden", condition ? 0 : 1);
  }

  /**
   * Makes a field mandatory conditionally.
   */
  function setRequired(frm, fieldname, required) {
    frm.set_df_property(fieldname, "reqd", required ? 1 : 0);
  }

  // ─── PUBLIC API ───────────────────────────────────────────────────────────

  return {
    searchDrug,
    createScannerHandler,
    fetchFefo,
    showBatchDialog,
    checkInteractions,
    validatePrescription,
    computeCartTotals,
    computeChange,
    enforceMrp,
    getPaymentModeFields,
    printReceipt,
    openReceiptWindow,
    flt,
    round2,
    fmtCurrency,
    fmtQty,
    fmtDate,
    daysUntilExpiry,
    expiryBadge,
    toast,
    toastSuccess,
    toastError,
    toastWarn,
    toggleField,
    setRequired,
    setChildValue,
    PAYMENT_MODES,
    CONTROLLED_MARK,
    RX_MARK,
  };

})();