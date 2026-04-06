// Copyright (c) 2026, Alool Technologies and contributors
// For license information, please see license.txt

frappe.ui.form.on("Payment", {
	refresh(frm) {
        custom_buttons(frm);
        // default_buttons(frm);
      
	},

    grand_total: function(frm) { utils_inwords(frm);},
    payment_type: function(frm) {
        updateAccountingEntries(frm);
      
    },
});


frappe.ui.form.on('Payment Item', {
    account: function(frm, cdt, cdn) {
        let row = locals[cdt][cdn];
        if (row.account) {
            frappe.call({
                method: 'clinix.controllers.utils.get_account_balance',
                args: {
                    account: row.account
                },
                callback: function(r) {
                    if (r.message !== undefined) {
                        frappe.model.set_value(cdt, cdn, 'balance_acc', r.message);
                    } else {
                        frappe.model.set_value(cdt, cdn, 'balance_acc', 0);
                    }
                }
            });
        }},
    debit: function(frm, cdt, cdn) {
        let row = locals[cdt][cdn];

        if (frm.doc.payment_type === "Receive") {
            row.debit = 0;
            frappe.msgprint(__('Debit cannot be entered for payment type "Receive".'));
            frm.refresh_field("accounting_entries");
        }
    },
    credit: function(frm, cdt, cdn) {
        let row = locals[cdt][cdn];

        if (frm.doc.payment_type === "Pay") {
            row.credit = 0;
            frappe.msgprint(__('Credit cannot be entered for payment type "Pay".'));
            frm.refresh_field("accounting_entries");
        } else {
            validateCreditBalance(frm, cdt, cdn);
        }
    },
    balance_acc: function(frm, cdt, cdn) {
        validateCreditBalance(frm, cdt, cdn);
    }
});

function validateCreditBalance(frm, cdt, cdn) {
    let row = locals[cdt][cdn];

    if (row.credit > row.balance_acc && row.balance_check == 1) {
        frappe.msgprint(__('No sufficient balance in selected account.'));
        frm.refresh_field("accounting_entries");
    }
};
function updateAccountingEntries(frm) {
    let payment_type = frm.doc.payment_type;
    let amount = frm.doc.amount;

    if (payment_type !== undefined) {
        frm.clear_table("accounting_entries");

        if (payment_type === "Pay") {
            let accounting_entry = frm.add_child("accounting_entries");
            accounting_entry.credit = amount;
            accounting_entry.debit = 0;
        } else if (payment_type === "Receive") {
            let accounting_entry = frm.add_child("accounting_entries");
            accounting_entry.debit = amount;
            accounting_entry.credit = 0;
        } else if (payment_type === "Transfer") {
            let debit_entry = frm.add_child("accounting_entries");
            debit_entry.debit = amount;
            debit_entry.credit = 0;

            let credit_entry = frm.add_child("accounting_entries");
            credit_entry.credit = amount;
            credit_entry.debit = 0;
        }

        frm.refresh_field("accounting_entries");
    }
}



function custom_buttons(frm) {

    if (frm.doc.docstatus === 1) {
        frm.add_custom_button(__('Reset to Draft'), function() {
            frappe.call({
                method: 'clinix.controllers.pv.update.reset_to_draft',
                args: {
                    doctype: frm.doc.doctype,
                    docname: frm.doc.name,
                },
                callback: function() { frm.reload_doc(); }
            });
        }, __("Actions"));
    

   
        frm.add_custom_button(__('General Ledger'), function() {
            frappe.set_route('query-report', 'General Ledger', {
                voucher_no: frm.doc.name,
                company: frm.doc.company,       
                to_date: frm.doc.date,       
            });
        }, __('View Reports'));
        frm.add_custom_button(__('Expenditure'), function() {
            frappe.set_route('query-report', 'Expenditure Report', {
                voucher_no: frm.doc.name,
                project: frm.doc.project,       
                to_date: frm.doc.date,       
            });
        }, __('View Reports'));
    
        
        
        frm.page.set_inner_btn_group_as_primary(__("Actions"));
}
   
}