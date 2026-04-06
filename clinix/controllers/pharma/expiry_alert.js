// doctypes/expiry_alert/expiry_alert.js

frappe.ui.form.on("Expiry Alert", {

  refresh(frm) {
    _setLevelIndicator(frm);

    if (!frm.is_new() && frm.doc.status === "Active") {
      frm.add_custom_button(__("Acknowledge"), () => {
        frappe.call({
          method: "acknowledge",
          doc:    frm.doc,
          callback() {
            frm.reload_doc();
            frappe.show_alert({
              message: __("Alert acknowledged."),
              indicator: "green"
            });
          }
        });
      });
    }
  },
});

function _setLevelIndicator(frm) {
  const colours = {
    "Critical (≤30 days)": "red",
    "Warning (≤60 days)":  "orange",
    "Notice (≤90 days)":   "yellow",
  };
  const colour = colours[frm.doc.alert_level] || "blue";
  if (frm.doc.alert_level) {
    frm.dashboard.add_indicator(__(frm.doc.alert_level), colour);
  }
  if (frm.doc.days_to_expiry !== undefined) {
    frm.dashboard.add_indicator(
      __("{0} days to expiry", [frm.doc.days_to_expiry]),
      colour
    );
  }
}