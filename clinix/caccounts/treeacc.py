
# import frappe
# from frappe import _
# from json import loads
# from frappe.utils import (
# 	add_days,cint,create_batch,cstr,flt,formatdate,get_datetime,get_number_format_info,getdate,now,nowdate,
# )

# @frappe.whitelist()
# def add_ac(args=None):
# 	from frappe.desk.treeview import make_tree_args

# 	if not args:
# 		args = frappe.local.form_dict

# 	args.doctype = "Account"
# 	args = make_tree_args(**args)

# 	ac = frappe.new_doc("Account")

# 	if args.get("ignore_permissions"):
# 		ac.flags.ignore_permissions = True
# 		args.pop("ignore_permissions")

# 	ac.update(args)

# 	if not ac.parent_account:
# 		ac.parent_account = args.get("parent")

# 	ac.old_parent = ""
# 	ac.freeze_account = "No"
# 	if cint(ac.get("is_root")):
# 		ac.parent_account = None
# 		ac.flags.ignore_mandatory = True

# 	ac.insert()

# 	return ac.name


# @frappe.whitelist()
# def add_cc(args=None):
# 	from frappe.desk.treeview import make_tree_args

# 	if not args:
# 		args = frappe.local.form_dict

# 	args.doctype = "Cost Center"
# 	args = make_tree_args(**args)

# 	if args.parent_cost_center == args.company:
# 		args.parent_cost_center = "{} - {}".format(
# 			args.parent_cost_center, frappe.get_cached_value("Company", args.company, "abbr")
# 		)

# 	cc = frappe.new_doc("Cost Center")
# 	cc.update(args)

# 	if not cc.parent_cost_center:
# 		cc.parent_cost_center = args.get("parent")

# 	cc.old_parent = ""
# 	cc.insert()
# 	return cc.name



# #------------------------------------------


# def fix_total_debit_credit():
# 	vouchers = frappe.db.sql(
# 		"""select voucher_type, voucher_no,
# 		sum(debit) - sum(credit) as diff
# 		from `tabGL Entry`
# 		group by voucher_type, voucher_no
# 		having sum(debit) != sum(credit)""",
# 		as_dict=1,
# 	)

# 	for d in vouchers:
# 		if abs(d.diff) > 0:
# 			dr_or_cr = d.voucher_type == "Sales Invoice" and "credit" or "debit"

# 			frappe.db.sql(
# 				"""update `tabGL Entry` set {} = {} + {}
# 				where voucher_type = {} and voucher_no = {} and {} > 0 limit 1""".format(
# 					dr_or_cr, dr_or_cr, "%s", "%s", "%s", dr_or_cr
# 				),
# 				(d.diff, d.voucher_type, d.voucher_no),
# 			)


# def get_currency_precision():
# 	precision = cint(frappe.db.get_default("currency_precision"))
# 	if not precision:
# 		number_format = frappe.db.get_default("number_format") or "#,###.##"
# 		precision = get_number_format_info(number_format)[2]

# 	return precision




# def get_account_name(account_type=None, root_type=None, is_group=None, account_currency=None, company=None):
# 	"""return account based on matching conditions"""
# 	return frappe.db.get_value(
# 		"Account",
# 		{
# 			"account_type": account_type or "",
# 			"root_type": root_type or "",
# 			"is_group": is_group or 0,
# 			"account_currency": account_currency or frappe.defaults.get_defaults().currency,
# 			"company": company or frappe.defaults.get_defaults().company,
# 		},
# 		"name",
# 	)


# @frappe.whitelist()
# def get_companies():
# 	"""get a list of companies based on permission"""
# 	return [d.name for d in frappe.get_list("Company", fields=["name"], order_by="name")]


# @frappe.whitelist()
# def get_children(doctype, parent, company, is_root=False, include_disabled=False):
# 	if isinstance(include_disabled, str):
# 		include_disabled = loads(include_disabled)
# 	from clinix.caccounts.report.financial_statements import sort_accounts

# 	parent_fieldname = "parent_" + doctype.lower().replace(" ", "_")
# 	fields = ["name as value", "is_group as expandable"]
# 	filters = [["docstatus", "<", 2]]
# 	if frappe.db.has_column(doctype, "disabled") and not include_disabled:
# 		filters.append(["disabled", "=", False])

# 	filters.append([f'ifnull(`{parent_fieldname}`,"")', "=", "" if is_root else parent])

# 	if is_root:
# 		fields += ["root_type", "report_type", "account_currency"] if doctype == "Account" else []
# 		filters.append(["company", "=", company])

# 	else:
# 		fields += ["root_type", "account_currency"] if doctype == "Account" else []
# 		fields += [parent_fieldname + " as parent"]

# 	acc = frappe.get_list(doctype, fields=fields, filters=filters)

# 	if doctype == "Account":
# 		sort_accounts(acc, is_root, key="value")

# 	return acc


# @frappe.whitelist()
# def get_account_balances(accounts, company):
# 	if isinstance(accounts, str):
# 		accounts = loads(accounts)

# 	if not accounts:
# 		return []

# 	company_currency = frappe.get_cached_value("Company", company, "default_currency")

# 	for account in accounts:
# 		account["company_currency"] = company_currency
# 		account["balance"] = flt(get_balance_on(account["value"], in_account_currency=False, company=company))
# 		if account["account_currency"] and account["account_currency"] != company_currency:
# 			account["balance_in_account_currency"] = flt(get_balance_on(account["value"], company=company))

# 	return accounts
