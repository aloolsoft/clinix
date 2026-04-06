# Copyright (c) 2026, Alool Technologies and contributors
# For license information, please see license.txt

"""pharma/doctype/sales_invoice/sales_invoice.py

Sales Invoice — generated automatically from POS Sale in a background job.
Never created manually at the counter. Finance controller posts GL entries
on submit: DR Cash/AR, CR Sales Income, CR VAT Payable, DR COGS, CR Inventory.
"""
import frappe
from frappe import _
from frappe.utils import flt
from pharma.controllers.transaction_controller import TransactionController


class SalesInvoice(TransactionController):

    def validate(self):
        self._set_posting_date()
        self._validate_items()
        self._calculate_totals()
        self._set_status()

    def on_submit(self):
        self.status             = "Unpaid"
        self.outstanding_amount = flt(self.grand_total)
        # If payment was immediate (POS cash sale) mark as paid right away
        if self.custom_pos_sale:
            pos_mode = frappe.db.get_value("POS Sale", self.custom_pos_sale, "payment_mode")
            if pos_mode in ("Cash", "M-Pesa"):
                self.outstanding_amount = 0
                self.status = "Paid"
        self.save(ignore_permissions=True)

    def on_cancel(self):
        self.status             = "Cancelled"
        self.outstanding_amount = 0

    def _validate_items(self):
        if not self.items:
            frappe.throw(_("Sales Invoice must have at least one item."))
        for i, item in enumerate(self.items, 1):
            if not item.drug_code:
                frappe.throw(_(f"Row {i}: Drug code is required."))
            if flt(item.qty) <= 0:
                frappe.throw(_(f"Row {i}: Quantity must be greater than zero."))
            if flt(item.rate) < 0:
                frappe.throw(_(f"Row {i}: Rate cannot be negative."))
            item.amount    = round(flt(item.qty) * flt(item.rate), 2)
            item.tax_amount = round(
                flt(item.amount) * flt(item.get("tax_rate", 0)) / 100, 2
            )

    def _calculate_totals(self):
        subtotal         = sum(flt(i.amount)     for i in self.items)
        total_tax        = sum(flt(i.tax_amount) for i in self.items)
        discount_amt     = round(flt(subtotal) * flt(self.get("discount_pct", 0)) / 100, 2)
        self.subtotal    = round(subtotal, 2)
        self.discount_amt = discount_amt
        self.total_tax   = round(total_tax, 2)
        self.grand_total = round(subtotal - discount_amt + total_tax, 2)

    def mark_paid(self, amount):
        new_outstanding         = max(0, flt(self.outstanding_amount) - flt(amount))
        self.outstanding_amount = new_outstanding
        self.status             = "Paid" if new_outstanding == 0 else "Partially Paid"
        self.save(ignore_permissions=True)
