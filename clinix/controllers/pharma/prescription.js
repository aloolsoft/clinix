// doctypes/prescription/prescription.js

frappe.ui.form.on("Prescription", {

  refresh(frm) {
    _setStatusIndicator(frm);
    _addDispenseButton(frm);
    _lockIfDispensed(frm);
  },

  valid_until(frm) {
    if (frm.doc.valid_until && frm.doc.prescription_date) {
      if (frappe.datetime.str_to_obj(frm.doc.valid_until) <
          frappe.datetime.str_to_obj(frm.doc.prescription_date)) {
        frappe.show_alert({
          message: __("Valid Until cannot be before Prescription Date."),
          indicator: "red"
        });
        frm.set_value("valid_until", "");
      }
    }
    _checkExpiry(frm);
  },
});

frappe.ui.form.on("Prescription Item", {
  drug_name(frm, cdt, cdn) {
    const row = locals[cdt][cdn];
    if (!row.drug_name) return;

    frappe.call({
      method: "pharma_core.api.pos_api.get_drug_details",
      args:   { drug_code: row.drug_name },
      callback(r) {
        const d = r.message;
        if (!d) return;
        frappe.model.set_value(cdt, cdn, "qty_prescribed",
          row.qty_prescribed || 0);
        if (!d.requires_prescription) {
          frappe.show_alert({
            message: __("{0} is an OTC drug and may not need a prescription.", [d.drug_name]),
            indicator: "blue"
          });
        }
      }
    });
  }
});

// ── Helpers ────────────────────────────────────────────────────────────────

function _setStatusIndicator(frm) {
  const colour = {
    "Active":              "green",
    "Partially Dispensed": "orange",
    "Dispensed":           "blue",
    "Expired":             "grey",
    "Cancelled":           "red",
  }[frm.doc.status] || "blue";

  frm.dashboard.add_indicator(__(frm.doc.status), colour);

  if (frm.doc.valid_until) {
    const days = frappe.datetime.get_diff(frm.doc.valid_until, frappe.datetime.get_today());
    if (days >= 0 && days <= 3) {
      frm.dashboard.add_indicator(
        __("Expires in {0} day(s)", [days]),
        "orange"
      );
    } else if (days < 0) {
      frm.dashboard.add_indicator(__("Expired"), "red");
    }
  }
}

function _addDispenseButton(frm) {
  if (!frm.is_new() && frm.doc.status === "Active" ||
      frm.doc.status === "Partially Dispensed") {
    frm.add_custom_button(__("Dispense at POS"), () => {
      window.open(
        `/pharma_pos?rx_ref=${encodeURIComponent(frm.doc.name)}`,
        "_blank"
      );
    }, __("Actions"));
  }
}

function _lockIfDispensed(frm) {
  if (frm.doc.status === "Dispensed" || frm.doc.status === "Expired") {
    frm.disable_form();
  }
}

function _checkExpiry(frm) {
  if (!frm.doc.valid_until) return;
  const today = frappe.datetime.get_today();
  if (frm.doc.valid_until < today) {
    frm.set_value("status", "Expired");
    frappe.show_alert({
      message: __("This prescription has expired."),
      indicator: "red"
    });
  }
}