"""
doctypes/prescription/prescription.py
"""
import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import getdate, nowdate, flt, cint, add_days


class Prescription(Document):

    def before_insert(self):
        self.status = "Active"

    def validate(self):
        self._validate_dates()
        self._validate_items()
        self._check_expiry()

    def _validate_dates(self):
        if self.valid_until and getdate(self.valid_until) < getdate(self.prescription_date):
            frappe.throw(
                _("Valid Until date cannot be before Prescription Date.")
            )

    def _validate_items(self):
        if not self.items:
            frappe.throw(_("At least one drug must be on the prescription."))

        for item in self.items:
            if flt(item.qty_prescribed) <= 0:
                frappe.throw(
                    _("Row {0}: Quantity prescribed must be greater than zero.").format(
                        item.idx
                    )
                )
            # Check if drug requires_prescription is True on Drug Master
            req = frappe.db.get_value("Drug Master", item.drug_name, "requires_prescription")
            if not cint(req):
                frappe.msgprint(
                    _("Note: {0} does not require a prescription. "
                      "You may dispense it OTC.").format(item.drug_name),
                    indicator="blue"
                )

    def _check_expiry(self):
        if self.valid_until and getdate(self.valid_until) < getdate(nowdate()):
            self.status = "Expired"