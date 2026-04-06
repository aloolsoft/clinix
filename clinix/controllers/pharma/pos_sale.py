"""
doctypes/pos_sale/pos_sale.py
=================================
POS Sale is the core transaction document.
Handles validation, stock deduction, controlled substance logging,
prescription updates, and Sales Invoice generation.
"""

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import nowdate, nowdatetime, flt, cint
from clinix.utils.pharmacy_utils import (
    enforce_mrp,
    enforce_rx_for_cart,
    is_controlled_drug,
    create_controlled_substance_log,
    create_stock_issue_for_sale,
    get_pos_settings,
    compute_cart_totals,
    calculate_item_tax,
    get_fefo_batches,
    auto_select_batches,
)


class POSSale(Document):

    def before_insert(self):
        self.posting_date = self.posting_date or nowdate()
        self.posting_time = self.posting_time or nowdatetime().strftime("%H:%M:%S")
        self.cashier      = self.cashier or frappe.session.user

    def validate(self):
        self._validate_items()
        self._validate_payment()
        self._validate_prescription()
        self._resolve_batches()
        self._compute_totals()
        self._validate_mrp()

    def before_submit(self):
        self.status = "Completed"

    def on_submit(self):
        self._deduct_stock()
        self._log_controlled_substances()
        self._update_prescription()
        self._enqueue_sales_invoice()

    def on_cancel(self):
        self.status = "Cancelled"
        self._reverse_stock()

    # ── Validation ─────────────────────────────────────────────────────────

    def _validate_items(self):
        if not self.items:
            frappe.throw(_("Cannot complete sale with empty cart."))

        for item in self.items:
            if not item.drug_code:
                frappe.throw(_("Row {0}: Drug Code is required.").format(item.idx))
            if flt(item.qty) <= 0:
                frappe.throw(
                    _("Row {0}: Quantity must be greater than zero.").format(item.idx)
                )
            if flt(item.rate) <= 0:
                frappe.throw(
                    _("Row {0}: Rate must be greater than zero.").format(item.idx)
                )

    def _validate_payment(self):
        if self.payment_mode == "Cash":
            if flt(self.tendered_amt) < flt(self.grand_total):
                frappe.throw(
                    _("Tendered amount {0} is less than grand total {1}.").format(
                        self.tendered_amt, self.grand_total
                    )
                )
        if self.payment_mode == "M-Pesa" and not self.mpesa_code:
            frappe.throw(_("M-Pesa confirmation code is required."))

        if self.payment_mode == "Insurance" and not self.insurance_ref:
            frappe.throw(_("Insurance reference is required."))

    def _validate_prescription(self):
        settings = get_pos_settings()
        if not cint(settings.get("enable_rx_enforcement")):
            return

        for item in self.items:
            req = frappe.db.get_value("Drug Master", item.drug_code, "requires_prescription")
            if cint(req) and not self.rx_ref:
                frappe.throw(
                    _("{0} requires a prescription. Please link a Prescription.").format(
                        item.drug_name or item.drug_code
                    )
                )

    def _validate_mrp(self):
        for item in self.items:
            enforce_mrp(item.drug_code, item.rate)

    # ── Batch Resolution ───────────────────────────────────────────────────

    def _resolve_batches(self):
        """Auto-fill batch_no using FEFO if not already set."""
        for item in self.items:
            if not item.batch_no:
                allocs = auto_select_batches(item.drug_code, self.warehouse, item.qty)
                item.batch_no    = allocs[0]["batch_no"]
                item.expiry_date = allocs[0]["expiry_date"]

            # Always fetch drug name from master
            if not item.drug_name:
                item.drug_name = frappe.db.get_value(
                    "Drug Master", item.drug_code, "drug_name"
                ) or item.drug_code

    # ── Totals ─────────────────────────────────────────────────────────────

    def _compute_totals(self):
        for item in self.items:
            item.amount     = flt(item.rate * item.qty, 2)
            item.tax_amount = calculate_item_tax(item.rate, item.qty)

        totals = compute_cart_totals(
            [{"amount": i.amount, "tax_amount": i.tax_amount} for i in self.items],
            self.discount_pct
        )
        self.subtotal     = totals["subtotal"]
        self.discount_amt = totals["discount_amt"]
        self.total_tax    = totals["total_tax"]
        self.grand_total  = totals["grand_total"]

        if self.payment_mode == "Cash":
            self.change_amt = max(0, flt(self.tendered_amt) - self.grand_total)

    # ── Post-submit actions ────────────────────────────────────────────────

    def _deduct_stock(self):
        se_name = create_stock_issue_for_sale(self)
        self.db_set("stock_entry", se_name)

    def _log_controlled_substances(self):
        for item in self.items:
            if is_controlled_drug(item.drug_code):
                create_controlled_substance_log(self, item)

    def _update_prescription(self):
        if not self.rx_ref:
            return
        rx = frappe.get_doc("Prescription", self.rx_ref)
        for rx_item in rx.items:
            for pos_item in self.items:
                if rx_item.drug_name == pos_item.drug_code:
                    rx_item.qty_dispensed = flt(rx_item.qty_dispensed) + flt(pos_item.qty)
                    if flt(rx_item.qty_dispensed) >= flt(rx_item.qty_prescribed):
                        rx_item.is_dispensed = 1

        all_done = all(i.is_dispensed for i in rx.items)
        any_done = any(flt(i.qty_dispensed) > 0 for i in rx.items)
        rx.status = "Dispensed" if all_done else ("Partially Dispensed" if any_done else rx.status)
        rx.pos_sale_ref = self.name
        rx.save(ignore_permissions=True)

    def _enqueue_sales_invoice(self):
        frappe.enqueue(
            "pharma_core.utils.pharmacy_utils.create_sales_invoice_for_pos",
            pos_sale_name=self.name,
            queue="short",
        )

    def _reverse_stock(self):
        """On cancellation, create a reverse Material Receipt to restore stock."""
        if not self.stock_entry:
            return
        se = frappe.get_doc("Stock Entry", self.stock_entry)
        if se.docstatus == 1:
            se.cancel()