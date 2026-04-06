// Copyright (c) 2026, Alool Technologies and contributors
// For license information, please see license.txt
// Copyright (c) 2025, Innovex and contributors
// For license information, please see license.txt

frappe.query_reports["General Ledger"] = {
    "filters": [
        {
            "fieldname": "account",
            "label": __("Account"),
            "fieldtype": "Link",
            "options": "Account"
        },
		        {
            "fieldname": "from_date",
            "label": __("From Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.add_months(frappe.datetime.get_today(), -1),
        },
        {
            "fieldname": "to_date",
            "label": __("To Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.get_today()
        },
        {
            "fieldname": "branch",
            "label": __("Branch"),
            "fieldtype": "Link",
            "options": "Branch"
        },

        {
            "fieldname": "party",
            "label": __("Party"),
            "fieldtype": "Data"
        },
        {
            "fieldname": "voucher_no",
            "label": __("Voucher No"),
            "fieldtype": "Data"
        },
        // {
		// 	fieldname: "group_by",
		// 	label: __("Group by"),
		// 	fieldtype: "Select",
		// 	options: [
		// 		"",
		// 		{
		// 			label: __("Group by Voucher"),
		// 			value: "Group by Voucher",
		// 		},
		// 		{
		// 			label: __("Group by Voucher (Consolidated)"),
		// 			value: "Group by Voucher (Consolidated)",
		// 		},
		// 		{
		// 			label: __("Group by Account"),
		// 			value: "Group by Account",
		// 		},
		// 		{
		// 			label: __("Group by Project"),
		// 			value: "Group by Project",
		// 		},
		// 	],
		// 	default: "Group by Voucher (Consolidated)",
		// },
        {
            "fieldname": "fiscal_year",
            "label": __("Fiscal Year"),
            "fieldtype": "Link",
            "options": "Fiscal Year",
            // depends_on: "eval:doc.filter_based_on == 'Fiscal Year'",
			"default": "", // will be updated dynamically
            // "reqd": 1
        },

    
		{
            "fieldname": "company",
            "label": __("Company"),
            "fieldtype": "Link",
            "options": "Company",
            "reqd": 1,
            "default": frappe.defaults.get_default("company")
        },
		{
            "fieldname": "show_chart",
            "label": __("Show Chart"),
            "fieldtype": "Check",
            "default": 0
        }
    ],
    after_datatable_render: function(datatable) {
        let show_chart = frappe.query_report.get_filter_value('show_chart');
        if (show_chart) {
            let chart_data = datatable.get_data().chart;
            if (chart_data) {
                let chart = new frappe.Chart("#chart-container", {
                    data: chart_data,
                    type: 'bar', // or 'line', 'pie', etc.
                    height: 200
                });
            }
        } else {
            document.querySelector("#chart-container").innerHTML = "";
        }
    },
    onload: function(report) {
        report.page.add_inner_button(__('Clear Filters'), function () {
            const filters_to_clear = [
                "account","party","branch","voucher_no"
            ];
            filters_to_clear.forEach(field => report.set_filter_value(field, null));
        }).addClass("btn-primary");
        frappe.call({
            method: "clinix.caccounts.financial_utils.get_default_fiscal_year",
            callback: function (r) {
                if (r.message) {
                    report.set_filter_value("fiscal_year", r.message);
              
                }
            }
        });
        report.page.set_primary_action(__('Refresh'), function() {
            report.refresh();
        });


        report.page.add_inner_button("BVA Report", () => {
            frappe.set_route("query-report", "BVA Report");
        }, "Project Reports");
        report.page.add_inner_button("Expenditure Report", () => {
            frappe.set_route("query-report", "Expenditure Report");
        }, "Project Reports");

        report.page.add_inner_button("Instalment Report", () => {
            frappe.set_route("query-report", "Instalment Report");
        }, "Project Reports");

        // Financial Statements group button
        // report.page.add_inner_button("Financial Statements", () => {}, "Navigate to", "Financial Statements");

        // report.page.add_inner_button("General Ledger", () => {
        //     frappe.set_route("query-report", "General Ledger");
        // }, "Financial Statements");

        report.page.add_inner_button("Balance Sheet", () => {
            frappe.set_route("query-report", "Balance Sheet");
        }, "Financial Statements");

        report.page.add_inner_button("Trial Balance", () => {
            frappe.set_route("query-report", "Trial Balance");
        }, "Financial Statements");
    },
    formatter: function(value, row, column, data, default_formatter) {
        value = default_formatter(value, row, column, data);

        if (column.fieldname == "account") {
            value = "<span style='font-weight: bold;'>" + value + "</span>";
        } else if (column.fieldname == "voucher_no") {
            value = `<a href="#Form/${data.voucher_type}/${data.voucher_no}">${data.voucher_no}</a>`;
        }
        if (data && column.fieldname === 'debit') {
            value = "<span style='color:green'>" + value + "</span>";
        }else if (data && column.fieldname === 'credit') {
            value = "<span style='color:red'>" + value + "</span>";
        }
        if (data && column.fieldname === 'balance' &&data.balance >0) {
            value = "<span style='font-weight: bold;'>" + value + "</span>";
        }else if (data && column.fieldname === 'balance' &&data.balance <0) { 
             value = "<span style='font-weight: bold;color:red''>" + value + "</span>";
        }else if (data && column.fieldname === 'balance' &&data.balance ==0) { 
            value = "<span style='font-weight: bold;color:orange''>" + value + "</span>";
       }
        return value;
    },
}
