"""
doctypes/expiry_alert/expiry_alert.py
"""
import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import nowdate, date_diff, getdate


class ExpiryAlert(Document):

    def before_insert(self):
        self.days_to_expiry = date_diff(self.expiry_date, nowdate())

    def validate(self):
        self.days_to_expiry = date_diff(self.expiry_date, nowdate())
        self._set_alert_level()

    def _set_alert_level(self):
        days = self.days_to_expiry
        if days <= 30:
            self.alert_level = "Critical (≤30 days)"
        elif days <= 60:
            self.alert_level = "Warning (≤60 days)"
        else:
            self.alert_level = "Notice (≤90 days)"

    @frappe.whitelist()
    def acknowledge(self):
        self.status = "Acknowledged"
        self.acknowledged_by = frappe.session.user
        self.save()
        frappe.msgprint(_("Alert acknowledged."))