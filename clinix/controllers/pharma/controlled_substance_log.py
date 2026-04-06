"""
doctypes/controlled_substance_log/controlled_substance_log.py
=============================================================
Immutable audit log for every narcotic/scheduled drug dispensed.
No delete or amend on any role. Submittable doc.
"""
import frappe
from frappe import _
from frappe.model.document import Document


class ControlledSubstanceLog(Document):

    def before_insert(self):
        # Ensure the drug is actually controlled
        is_controlled = frappe.db.get_value(
            "Drug Master", self.drug_code, "is_controlled"
        )
        if not is_controlled:
            frappe.throw(
                _("{0} is not marked as a controlled substance.").format(self.drug_code)
            )

    def validate(self):
        if not self.drug_code:
            frappe.throw(_("Drug Code is required."))
        if not self.pos_sale:
            frappe.throw(_("POS Sale reference is required."))

    def before_submit(self):
        # Lock dispensed_at — set exactly once
        if not self.dispensed_at:
            from frappe.utils import now_datetime
            self.dispensed_at = now_datetime()

    def on_trash(self):
        frappe.throw(_("Controlled Substance Log records cannot be deleted."))

    def after_insert(self):
        # Notify pharmacy manager of controlled substance dispensing
        self._notify_manager()

    def _notify_manager(self):
        managers = frappe.db.get_all(
            "User",
            filters={"role_profile_name": ["like", "%Pharmacy Manager%"]},
            fields=["name"]
        )
        for m in managers:
            frappe.publish_realtime(
                "controlled_substance_dispensed",
                {
                    "drug":     self.drug_name,
                    "qty":      self.qty_dispensed,
                    "cashier":  self.dispensed_by,
                    "sale":     self.pos_sale,
                },
                user=m.name
            )