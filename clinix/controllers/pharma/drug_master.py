"""
doctypes/drug_master/drug_master.py
"""
import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, cint


class DrugMaster(Document):

    def before_save(self):
        self._sync_name_field()
        self._validate_mrp_vs_rate()
        self._validate_controlled_fields()

    def validate(self):
        self._validate_mrp_vs_rate()
        self._validate_controlled_fields()
        self._validate_batch_tracking()

    def _sync_name_field(self):
        """Ensure drug_code is unique-safe and uppercased."""
        if self.drug_code:
            self.drug_code = self.drug_code.strip().upper()

    def _validate_mrp_vs_rate(self):
        if flt(self.standard_rate) and flt(self.mrp):
            if flt(self.standard_rate) > flt(self.mrp):
                frappe.throw(
                    _("Standard Rate {0} cannot exceed MRP {1}.").format(
                        self.standard_rate, self.mrp
                    )
                )

    def _validate_controlled_fields(self):
        if cint(self.is_controlled) and not self.schedule_class:
            frappe.throw(
                _("Schedule Class is required for controlled substances.")
            )
        if not cint(self.is_controlled):
            self.schedule_class = ""

    def _validate_batch_tracking(self):
        """All drugs in a pharmacy should be batch-tracked."""
        if not cint(self.is_batch_tracked):
            frappe.msgprint(
                _("Warning: Batch tracking is disabled for {0}. "
                  "This is not recommended for pharmaceutical products.").format(
                    self.drug_name),
                indicator="orange"
            )

    def on_update(self):
        """Clear POS settings cache on drug update."""
        frappe.cache().delete_key("pos_settings")