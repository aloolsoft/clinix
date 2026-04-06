# Copyright (c) 2026, Alool Technologies and contributors
# For license information, please see license.txt
# Copyright (c) 2025, Innovex and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from collections import defaultdict
from frappe.utils import flt, getdate, add_days, add_months
import math
from clinix.controllers.utils import get_account_balance  

def execute(filters=None):
    columns = get_columns()
    data = get_data(filters or {})
    # data = get_data(filters or {})
    
    chart = get_chart_data(columns, data, filters)
    currency = filters.presentation_currency or frappe.get_cached_value("Company", filters.company, "default_currency")
    report_summary = get_report_summary(data, currency, filters)
    

    return columns, data, None, chart, report_summary

def get_columns():
    return [
        {"label": "Posting Date", "fieldname": "posting_date", "fieldtype": "Date", "width": 110},
        {"label": "Account", "fieldname": "account", "fieldtype": "Link", "options": "Account", "width": 170},
        {"label": "Debit", "fieldname": "debit", "fieldtype": "Currency", "width": 100},
        {"label": "Credit", "fieldname": "credit", "fieldtype": "Currency", "width": 100},
        {"label": "Balance", "fieldname": "balance", "fieldtype": "Currency", "width": 140},
        {"label": "Voucher Type", "fieldname": "voucher_type", "fieldtype": "Link", "options": "DocType", "width": 130},
        {"label": "Purpose", "fieldname": "purpose", "fieldtype": "Small Text", "width": 130},
        {"label": "Voucher No", "fieldname": "voucher_no", "fieldtype": "Dynamic Link", "options": "voucher_type", "width": 150},
        # {"label": "Project", "fieldname": "project", "fieldtype": "Link", "options": "Project", "width": 120},
        {"label": "Branch", "fieldname": "branch", "fieldtype": "Link", "options": "Branch", "width": 120},
        {"label": "Party", "fieldname": "party", "fieldtype": "Dynamic Link", "options": "party_type", "width": 150},
        {"label": "Party Type", "fieldname": "party_type", "fieldtype": "Link", "options": "Party Type", "width": 100},
        {"label": "Remarks", "fieldname": "remarks", "fieldtype": "Data", "width": 200},
    ]



from collections import defaultdict
from datetime import datetime, timedelta
import calendar

def get_data(filters):
    conditions = []
    params = {}

    for field in ["account", "branch", "project", "party", "voucher_no","fiscal_year"]:
        if filters.get(field):
            conditions.append(f"{field} = %({field})s")
            params[field] = filters.get(field)

    if filters.get("from_date"):
        conditions.append("posting_date >= %(from_date)s")
        params["from_date"] = filters.get("from_date")
    if filters.get("to_date"):
        conditions.append("posting_date <= %(to_date)s")
        params["to_date"] = filters.get("to_date")

    where_clause = "WHERE " + " AND ".join(conditions) if conditions else ""

    # 1. Get opening balance from is_opening = 'Yes'
    opening_balance = 0
    if filters.get("account") :
        opening_balance = frappe.db.sql("""
            SELECT SUM(debit - credit)
            FROM `tabGL Entry`
            WHERE account = %(account)s AND is_opening = 'Yes'
        """, filters)[0][0] or 0

    # 2. Get main GL entries
    entries = frappe.db.sql(f"""
        SELECT
            posting_date, account, debit, credit, voucher_type, voucher_no,
       branch, party_type, party, remarks,fiscal_year
        FROM `tabGL Entry`
        {where_clause} AND is_opening = 'No' AND show_report=1
        ORDER BY posting_date, name
    """, params, as_dict=True)

    result = []

    # 3. Insert first opening balance
    if filters.get("account"):
        result.append({
            "posting_date": filters.get("from_date"),
            "account": "Opening Balance",
            "debit": opening_balance,
            "credit": 0,
            "balance": opening_balance,
            "voucher_type": "",
            "voucher_no": "",
            "remarks": "Auto Opening Balance"
        })

    balance = opening_balance
    current_month = None

    for row in entries:
        date_obj = row["posting_date"]
        month_key = date_obj.strftime("%Y-%m")

        # If new month, insert closing and opening
        if current_month and month_key != current_month:
            year, month = map(int, current_month.split("-"))
            last_day = calendar.monthrange(year, month)[1]
            closing_date = f"{current_month}-{last_day}"
            opening_date = f"{month_key}-01"

            # Insert closing for previous month
            result.append({
                "posting_date": closing_date,
                "account": "Closing Balance",
                "debit": 0,
                "credit": 0,
                "balance": balance,
                "voucher_type": "",
                "voucher_no": "",
                "remarks": "Auto Closing Balance"
            }) 

            # Insert opening for new month
            result.append({
                "posting_date": opening_date,
                "account": "Opening Balance",
                "debit": balance,
                "credit": 0,
                "balance": balance,
                "voucher_type": "",
                "voucher_no": "",
                "remarks": "Auto Opening Balance"
            })

        # Running balance
        balance += (row["debit"] or 0) - (row["credit"] or 0)
        row["balance"] = balance
        result.append(row)

        current_month = month_key

    # Final closing balance
    if current_month:
        year, month = map(int, current_month.split("-"))
        last_day = calendar.monthrange(year, month)[1]
        closing_date = f"{current_month}-{last_day}"
        result.append({
            "posting_date": closing_date,
            "account": "Closing Balance",
            "debit": 0,
            "credit": 0,
            "balance": balance,
            "voucher_type": "",
            "voucher_no": "",
            "remarks": "Auto Closing Balance"
        })

    return result


def get_chart_data(columns, data, filters):
    show_chart = filters.get('show_chart')
    if show_chart:
        labels = [d.get("label") for d in columns[1:]]

        debit_data, credit_data = [], []

        for row in data:
            debit_data.append(row['debit'])
            credit_data.append(row['credit'])

        datasets = [
            {"name": _("Debit"), "values": debit_data},
            {"name": _("Credit"), "values": credit_data}
        ]

        chart = {"data": {"labels": labels, "datasets": datasets}}

        chart["type"] = "bar"
        chart["fieldtype"] = "Currency"

        return chart

def get_report_summary(data, currency, filters):
    show_chart = filters.get('show_chart')
    if show_chart:
        total_debit = sum(d['debit'] for d in data)
        total_credit = sum(d['credit'] for d in data)
        balance = total_debit - total_credit

        return [
            {"value": total_debit, "label": _("Total Debit"), "datatype": "Currency", "currency": currency},
            {"type": "separator", "value": "-"},
            {"value": total_credit, "label": _("Total Credit"), "datatype": "Currency", "currency": currency},
            {"type": "separator", "value": "=", "color": "blue"},
            {
                "value": balance,
                "indicator": "Green" if balance == 0 else "Red",
                "label": _("Balance"),
                "datatype": "Currency",
                "currency": currency,
            },
        ]

def add_months(start_date, months):
    month = start_date.month - 1 + months
    year = int(start_date.year + month / 12)
    month = month % 12 + 1
    day = min(start_date.day, [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1])
    return start_date.replace(year=year, month=month, day=day)
