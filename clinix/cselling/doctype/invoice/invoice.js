// Copyright (c) 2026, Alool Technologies and contributors
// For license information, please see license.txt

frappe.ui.form.on("Invoice", {
	refresh(frm) {
		if (frm.doc.__islocal) {
			// add missing " " arg in split method
			let actionuser = frappe.session.user;

			frm.set_value("teller", actionuser) ;
		}
	},
});

frappe.ui.form.on("Invoice Item", {
  quantity: function (frm) {
    nw_calculate_totals(frm);
  },
  unit_cost: function (frm) {
    nw_calculate_totals(frm);
  },
  items_add: function (frm) {
    nw_calculate_totals(frm);
 
  },
  items_remove: function (frm) {
    nw_calculate_totals(frm);
  },
  	items_add(doc, cdt, cdn) {
          nw_calculate_totals(frm);
		var row = frappe.get_doc(cdt, cdn);
		if (doc.item_code) {
			row.item_code = doc.item_code;
			refresh_field("item_code", cdn, "items");
		} 
	}
});

function nw_calculate_totals(frm) {
  let sub_total = 0;
  let grand_total = sub_total;


  // Calculate item totals and accumulate sub_total
  (frm.doc.items || []).forEach((item) => {
    const quantity = flt(item.quantity || 0);
    const unit_cost = flt(item.unit_cost || 0);
    item.total = quantity * unit_cost;
    sub_total += item.total;
  });


  grand_total = sub_total
  frm.set_value("sub_total", sub_total);
  frm.set_value("grand_total", grand_total);


  // Refresh relevant fields
  frm.refresh_fields([
    "items",
    "sub_total",
    "grand_total",
  ]);
//   utils_inwords(frm);
}