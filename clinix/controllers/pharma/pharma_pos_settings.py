"""
doctypes/pharma_pos_settings/pharma_pos_settings.py
"""
import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, cint


class PharmaPOSSettings(Document):

    def validate(self):
        if flt(self.tax_rate) < 0 or flt(self.tax_rate) > 100:
            frappe.throw(_("Tax Rate must be between 0 and 100."))

        if cint(self.allow_discount) and flt(self.max_discount_pct) <= 0:
            frappe.throw(
                _("Max Discount % must be set when discounts are enabled.")
            )

        if cint(self.expiry_alert_days) <= 0:
            self.expiry_alert_days = 90

        if cint(self.scanner_threshold_ms) <= 0:
            self.scanner_threshold_ms = 300

    def on_update(self):
        # Clear the cached settings
        frappe.cache().delete_key("pos_settings")
        frappe.publish_realtime("pos_settings_updated", {})