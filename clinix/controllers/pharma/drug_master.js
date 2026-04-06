// doctypes/drug_master/drug_master.js

frappe.ui.form.on("Drug Master", {

  refresh(frm) {
    _toggleControlledFields(frm);
    _addStockButton(frm);
    _addSubstitutesInfo(frm);
    _setDrugCodeReadonly(frm);
  },

  is_controlled(frm) {
    _toggleControlledFields(frm);
  },

  drug_code(frm) {
    if (frm.doc.drug_code) {
      frm.set_value("drug_code", frm.doc.drug_code.toUpperCase());
    }
  },

  standard_rate(frm) {
    _warnMrpExceeded(frm);
  },

  mrp(frm) {
    _warnMrpExceeded(frm);
  },

  dosage_form(frm) {
    // Suggest UOM based on dosage form
    const suggestions = {
      "Tablet":     "Tablet",
      "Capsule":    "Capsule",
      "Syrup":      "Bottle",
      "Injection":  "Vial",
      "Cream":      "Tube",
      "Drops":      "Bottle",
      "Inhaler":    "Piece",
    };
    const suggested = suggestions[frm.doc.dosage_form];
    if (suggested && !frm.doc.uom) {
      frm.set_value("uom", suggested);
    }
  },
});

// ── Interactions child table ───────────────────────────────────────────────
frappe.ui.form.on("Drug Interaction", {
  interacting_drug(frm, cdt, cdn) {
    const row = locals[cdt][cdn];
    if (row.interacting_drug === frm.doc.name) {
      frappe.model.set_value(cdt, cdn, "interacting_drug", "");
      frappe.show_alert({
        message: __("A drug cannot interact with itself."),
        indicator: "red"
      });
    }
  }
});

// ── Helpers ────────────────────────────────────────────────────────────────

function _toggleControlledFields(frm) {
  const controlled = cint(frm.doc.is_controlled);
  frm.set_df_property("schedule_class", "hidden", !controlled);
  frm.set_df_property("schedule_class", "reqd",   controlled ? 1 : 0);
  frm.toggle_reqd("drug_license_no", controlled);
}

function _warnMrpExceeded(frm) {
  if (frm.doc.standard_rate && frm.doc.mrp) {
    if (flt(frm.doc.standard_rate) > flt(frm.doc.mrp)) {
      frappe.show_alert({
        message: __("Standard Rate exceeds MRP!"),
        indicator: "red"
      });
    }
  }
}

function _addStockButton(frm) {
  if (!frm.is_new()) {
    frm.add_custom_button(__("Stock Availability"), () => {
      frappe.call({
        method: "pharma_core.api.pos_api.get_drug_details",
        args:   { drug_code: frm.doc.name },
        callback(r) {
          const d = r.message;
          const batches = (d.batches || []).map(b => `
            <tr>
              <td>${b.batch_no}</td>
              <td>${b.expiry_date || "N/A"}</td>
              <td>${b.available_qty}</td>
            </tr>`).join("");

          frappe.msgprint({
            title: __("Stock — {0}", [d.drug_name]),
            message: `
              <p><strong>Total Available:</strong> ${d.available_qty} ${d.uom}</p>
              <table class="table table-sm table-bordered">
                <thead><tr>
                  <th>Batch</th><th>Expiry</th><th>Qty</th>
                </tr></thead>
                <tbody>${batches || "<tr><td colspan='3'>No stock</td></tr>"}</tbody>
              </table>`,
            wide: true,
          });
        }
      });
    }, __("Actions"));

    frm.add_custom_button(__("View Substitutes"), () => {
      frappe.call({
        method: "pharma_core.api.pos_api.get_drug_substitutes",
        args:   { drug_code: frm.doc.name },
        callback(r) {
          const subs = r.message || [];
          if (!subs.length) {
            frappe.msgprint(__("No substitutes defined."));
            return;
          }
          const rows = subs.map(s => `
            <tr>
              <td>${s.drug_name}</td>
              <td>${s.dosage_form || ""}</td>
              <td>${s.strength || ""}</td>
              <td>${s.standard_rate || ""}</td>
              <td>${s.is_preferred ? "✓" : ""}</td>
            </tr>`).join("");
          frappe.msgprint({
            title: __("Substitutes for {0}", [frm.doc.drug_name]),
            message: `<table class="table table-sm table-bordered">
              <thead><tr>
                <th>Drug</th><th>Form</th><th>Strength</th>
                <th>Rate</th><th>Preferred</th>
              </tr></thead>
              <tbody>${rows}</tbody>
            </table>`,
            wide: true,
          });
        }
      });
    }, __("Actions"));
  }
}

function _addSubstitutesInfo(frm) {
  if (frm.doc.is_controlled) {
    frm.dashboard.add_indicator(
      __("⚠️ Controlled Substance ({0})", [frm.doc.schedule_class]),
      "red"
    );
  }
}

function _setDrugCodeReadonly(frm) {
  // drug_code should not change after first save to maintain referential integrity
  if (!frm.is_new()) {
    frm.set_df_property("drug_code", "read_only", 1);
  }
}

function cint(val) { return parseInt(val) || 0; }
function flt(val)  { return parseFloat(val) || 0; }