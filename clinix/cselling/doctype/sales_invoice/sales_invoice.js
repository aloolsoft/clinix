// Copyright (c) 2026, Alool Technologies and contributors
// For license information, please see license.txt
// pharma/doctype/sales_invoice/sales_invoice.js
frappe.ui.form.on('Sales Invoice', {
    refresh(frm) {
        frm.trigger('show_outstanding');

        if (frm.doc.docstatus === 1 && frm.doc.outstanding_amount > 0) {
            frm.add_custom_button(__('Receive Payment'), () => {
                const d = frappe.model.get_new_doc('Payment Entry');
                d.payment_type    = 'Receive';
                d.party_type      = 'Customer';
                d.party           = frm.doc.customer;
                d.paid_amount     = frm.doc.outstanding_amount;
                d.mode_of_payment = 'Cash';
                frappe.set_route('Form', 'Payment Entry', d.name);
            }, __('Create'));
        }

        if (frm.doc.custom_pos_sale) {
            frm.add_custom_button(__('View POS Sale'), () => {
                frappe.set_route('Form', 'POS Sale', frm.doc.custom_pos_sale);
            });
        }

        if (frm.doc.docstatus === 1) {
            frm.add_custom_button(__('GL Entries'), () => {
                frappe.route_options = { voucher_no: frm.doc.name };
                frappe.set_route('List', 'GL Entry');
            });
        }
    },

    show_outstanding(frm) {
        if (frm.doc.docstatus !== 1) return;
        const out = frm.doc.outstanding_amount || 0;
        if (out <= 0) {
            frm.page.set_indicator(__('Paid'), 'green');
        } else if (out < frm.doc.grand_total) {
            frm.page.set_indicator(__(`Partially Paid — ${format_currency(out)}`), 'orange');
        } else {
            frm.page.set_indicator(__(`Unpaid — ${format_currency(out)}`), 'red');
        }
    },
});

frappe.ui.form.on('Sales Invoice Item', {
    drug_code(frm, cdt, cdn) {
        const row = locals[cdt][cdn];
        if (!row.drug_code) return;
        frappe.db.get_value('Drug Master', row.drug_code,
            ['drug_name', 'uom', 'standard_rate', 'mrp'], (r) => {
                frappe.model.set_value(cdt, cdn, 'drug_name', r.drug_name);
                frappe.model.set_value(cdt, cdn, 'uom', r.uom);
                frappe.model.set_value(cdt, cdn, 'mrp', r.mrp);
                if (!row.rate) frappe.model.set_value(cdt, cdn, 'rate', r.standard_rate);
                _calc_row(cdt, cdn);
            });
    },
    qty:      (frm, cdt, cdn) => _calc_row(cdt, cdn),
    rate:     (frm, cdt, cdn) => _calc_row(cdt, cdn),
    tax_rate: (frm, cdt, cdn) => _calc_row(cdt, cdn),
});

function _calc_row(cdt, cdn) {
    const row    = locals[cdt][cdn];
    const amount = Math.round((row.qty || 0) * (row.rate || 0) * 100) / 100;
    const tax    = Math.round(amount * ((row.tax_rate || 0) / 100) * 100) / 100;
    frappe.model.set_value(cdt, cdn, 'amount',     amount);
    frappe.model.set_value(cdt, cdn, 'tax_amount', tax);
}
