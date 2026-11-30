from datetime import datetime, date, timedelta
from typing import Optional

import pandas as pd
from fastapi import APIRouter, Query

from database import get_connection

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


def _load_sales_df(conn):
    df = pd.read_sql_query("SELECT * FROM sales", conn)
    if df.empty:
        return df
    df["sale_date"] = pd.to_datetime(df["sale_date"], errors="coerce")
    df["revenue"] = pd.to_numeric(df["revenue"], errors="coerce").fillna(0)
    df["profit"] = pd.to_numeric(df["profit"], errors="coerce").fillna(0)
    return df.dropna(subset=["sale_date"])


def _load_expenses_df(conn, start_date=None, end_date=None):
    df = pd.read_sql_query("SELECT * FROM expenses", conn)
    if df.empty:
        return df
    df["expense_date"] = pd.to_datetime(df["expense_date"], errors="coerce")
    df["amount"] = pd.to_numeric(df["amount"], errors="coerce").fillna(0)
    df = df.dropna(subset=["expense_date"])
    if start_date:
        df = df[df["expense_date"].dt.date >= start_date]
    if end_date:
        df = df[df["expense_date"].dt.date <= end_date]
    return df


def _summarize_expenses(expenses_df):
    if expenses_df.empty:
        return {
            "total_expenses": 0.0,
            "by_category": [],
            "monthly_expenses": [],
            "recent_expenses": [],
        }

    total_expenses = float(expenses_df["amount"].sum())

    by_category = (
        expenses_df.groupby("category")["amount"].sum().reset_index()
    )
    by_category.columns = ["category", "amount"]
    by_category = by_category.sort_values("amount", ascending=False)

    monthly = (
        expenses_df.groupby(expenses_df["expense_date"].dt.to_period("M"))["amount"]
        .sum()
        .reset_index()
    )
    monthly["expense_date"] = monthly["expense_date"].astype(str)
    monthly.columns = ["month", "amount"]

    recent = (
        expenses_df.sort_values(by="expense_date", ascending=False).head(10).copy()
    )
    recent["expense_date"] = recent["expense_date"].astype(str)

    return {
        "total_expenses": round(total_expenses, 2),
        "by_category": by_category.to_dict(orient="records"),
        "monthly_expenses": monthly.to_dict(orient="records"),
        "recent_expenses": recent[["description", "category", "amount", "expense_date"]].to_dict(orient="records"),
    }


@router.get("/meta")
def dashboard_meta():
    """Min/max sale date and product list, for populating filter controls."""
    conn = get_connection()
    df = _load_sales_df(conn)
    conn.close()

    if df.empty:
        return {"min_date": None, "max_date": None, "products": []}

    return {
        "min_date": df["sale_date"].min().date().isoformat(),
        "max_date": df["sale_date"].max().date().isoformat(),
        "products": sorted(df["product_name"].unique().tolist()),
    }


@router.get("/summary")
def dashboard_summary(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    product: Optional[str] = Query(None),
):
    conn = get_connection()
    df = _load_sales_df(conn)
    inventory_df = pd.read_sql_query("SELECT * FROM inventory", conn)
    expenses_df = _load_expenses_df(conn, start_date, end_date)
    conn.close()

    expenses_summary = _summarize_expenses(expenses_df)

    if df.empty:
        return {"empty": True, "expenses": expenses_summary}

    if start_date:
        df = df[df["sale_date"].dt.date >= start_date]
    if end_date:
        df = df[df["sale_date"].dt.date <= end_date]
    if product and product != "All":
        df = df[df["product_name"] == product]

    if df.empty:
        return {"empty": True, "expenses": expenses_summary}

    total_orders = len(df)
    total_revenue = float(df["revenue"].sum())
    total_profit = float(df["profit"].sum())

    highest_revenue_product = df.groupby("product_name")["revenue"].sum().idxmax()
    highest_profit_product = df.groupby("product_name")["profit"].sum().idxmax()
    average_order_value = float(df["revenue"].mean())

    low_stock = inventory_df[
        inventory_df["quantity"] <= inventory_df["reorder_threshold"]
    ]

    daily_revenue = (
        df.groupby(df["sale_date"].dt.date)["revenue"].sum().reset_index()
    )
    daily_revenue.columns = ["date", "revenue"]
    daily_revenue["date"] = daily_revenue["date"].astype(str)

    daily_profit = (
        df.groupby(df["sale_date"].dt.date)["profit"].sum().reset_index()
    )
    daily_profit.columns = ["date", "profit"]
    daily_profit["date"] = daily_profit["date"].astype(str)

    monthly_revenue = (
        df.groupby(df["sale_date"].dt.to_period("M"))["revenue"].sum().reset_index()
    )
    monthly_revenue["sale_date"] = monthly_revenue["sale_date"].astype(str)
    monthly_revenue.columns = ["month", "revenue"]

    monthly_profit = (
        df.groupby(df["sale_date"].dt.to_period("M"))["profit"].sum().reset_index()
    )
    monthly_profit["sale_date"] = monthly_profit["sale_date"].astype(str)
    monthly_profit.columns = ["month", "profit"]

    top_products = df["product_name"].value_counts().reset_index()
    top_products.columns = ["product", "orders"]

    product_revenue = (
        df.groupby("product_name")["revenue"].sum().reset_index()
    )
    product_revenue.columns = ["product", "revenue"]

    recent_sales = (
        df.sort_values(by="sale_date", ascending=False)
        .head(10)
        .copy()
    )
    recent_sales["sale_date"] = recent_sales["sale_date"].astype(str)

    net_profit = round(total_profit - expenses_summary["total_expenses"], 2)

    return {
        "empty": False,
        "kpis": {
            "total_orders": total_orders,
            "total_revenue": round(total_revenue, 2),
            "total_profit": round(total_profit, 2),
            "total_expenses": expenses_summary["total_expenses"],
            "net_profit": net_profit,
        },
        "expenses": expenses_summary,
        "executive_summary": {
            "highest_revenue_product": highest_revenue_product,
            "highest_profit_product": highest_profit_product,
            "average_order_value": round(average_order_value, 2),
            "total_products": int(inventory_df["item_name"].nunique()),
        },
        "inventory_overview": {
            "products_in_inventory": len(inventory_df),
            "total_stock": float(inventory_df["quantity"].sum()),
            "stock_value": round(float(inventory_df["stock_value"].fillna(0).sum()), 2) if "stock_value" in inventory_df else 0,
            "low_stock_count": len(low_stock),
            "low_stock_items": low_stock[
                ["item_name", "quantity", "reorder_threshold"]
            ].to_dict(orient="records"),
        },
        "charts": {
            "daily_revenue": daily_revenue.to_dict(orient="records"),
            "daily_profit": daily_profit.to_dict(orient="records"),
            "monthly_revenue": monthly_revenue.to_dict(orient="records"),
            "monthly_profit": monthly_profit.to_dict(orient="records"),
            "top_products": top_products.to_dict(orient="records"),
            "product_revenue": product_revenue.to_dict(orient="records"),
        },
        "recent_sales": recent_sales.to_dict(orient="records"),
    }


# ---------------------------------------------------------------------------
# Home page and calendar
# ---------------------------------------------------------------------------
# Timestamps are saved in UTC. `tz` is the browser's offset in minutes east of
# UTC (330 for India), so "today" and "this month" match the baker's clock.

def _local_today(tz: int) -> date:
    return (datetime.utcnow() + timedelta(minutes=tz)).date()


def _month_bounds(day: date):
    first = day.replace(day=1)
    prev_last = first - timedelta(days=1)
    return first.strftime("%Y-%m"), prev_last.strftime("%Y-%m")


def _online_items(cursor, order_ids):
    if not order_ids:
        return {}
    marks = ",".join("?" * len(order_ids))
    rows = cursor.execute(
        f"SELECT online_order_id, COALESCE(NULLIF(display_name, ''), product_name) AS name, quantity "
        f"FROM online_order_items WHERE online_order_id IN ({marks}) ORDER BY id",
        list(order_ids),
    ).fetchall()
    items = {}
    for r in rows:
        items.setdefault(r["online_order_id"], []).append({"name": r["name"], "quantity": r["quantity"]})
    return items


def _due_orders(cursor, where_online, where_walkin, params_online, params_walkin):
    """Online orders and walk-in orders in one list, shaped the same way."""
    online = cursor.execute(
        "SELECT id, external_id, customer_name, due_date, time_slot, status, total, "
        "payment_status, fulfilment FROM online_orders WHERE " + where_online,
        params_online,
    ).fetchall()
    items = _online_items(cursor, [r["id"] for r in online])
    result = [{
        "kind": "online",
        "id": r["id"],
        "ref": r["external_id"],
        "customer_name": r["customer_name"],
        "due_date": r["due_date"],
        "time_slot": r["time_slot"],
        "status": r["status"],
        "total": r["total"] or 0,
        "payment_status": r["payment_status"],
        "fulfilment": r["fulfilment"],
        "items": items.get(r["id"], []),
    } for r in online]

    walkin = cursor.execute(
        "SELECT id, product_name, quantity, selling_price, customer_name, due_date, "
        "delivery_status, payment_status FROM orders WHERE online_order_id IS NULL AND " + where_walkin,
        params_walkin,
    ).fetchall()
    result += [{
        "kind": "walkin",
        "id": r["id"],
        "ref": None,
        "customer_name": r["customer_name"],
        "due_date": r["due_date"],
        "time_slot": None,
        "status": r["delivery_status"],
        "total": round((r["selling_price"] or 0) * (r["quantity"] or 0), 2),
        "payment_status": r["payment_status"],
        "fulfilment": None,
        "items": [{"name": r["product_name"], "quantity": r["quantity"]}],
    } for r in walkin]

    result.sort(key=lambda o: (o["due_date"] or "", o["time_slot"] or "", o["kind"], o["id"]))
    return result


@router.get("/home")
def dashboard_home(
    today: Optional[date] = Query(None),
    tz: int = Query(330, ge=-720, le=840),
):
    """Everything the home page needs in one call: orders waiting for a yes/no,
    what is due today and tomorrow (and anything late), stock running low,
    this month's money and today's tasks."""
    today = today or _local_today(tz)
    tomorrow = today + timedelta(days=1)
    this_month, last_month = _month_bounds(today)
    shift = f"{tz:+d} minutes"

    conn = get_connection()
    cursor = conn.cursor()

    waiting = cursor.execute("SELECT COUNT(*) FROM online_orders WHERE status = 'new'").fetchone()[0]

    due = _due_orders(
        cursor,
        "status IN ('accepted', 'baking', 'ready') AND due_date IS NOT NULL AND due_date != '' AND due_date <= ?",
        "delivery_status = 'pending' AND due_date IS NOT NULL AND due_date != '' AND due_date <= ?",
        (tomorrow.isoformat(),),
        (tomorrow.isoformat(),),
    )
    for order in due:
        d = order["due_date"][:10]
        order["when"] = "late" if d < today.isoformat() else ("today" if d == today.isoformat() else "tomorrow")

    low = cursor.execute(
        "SELECT id, item_name, quantity, unit, reorder_threshold FROM inventory "
        "WHERE quantity <= reorder_threshold "
        "ORDER BY CASE WHEN reorder_threshold > 0 THEN quantity / reorder_threshold ELSE 0 END, item_name"
    ).fetchall()

    def money(month):
        sales = cursor.execute(
            "SELECT COUNT(*), COALESCE(SUM(revenue), 0), COALESCE(SUM(profit), 0) FROM sales "
            "WHERE strftime('%Y-%m', datetime(sale_date, ?)) = ?",
            (shift, month),
        ).fetchone()
        spent = cursor.execute(
            "SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE strftime('%Y-%m', datetime(expense_date, ?)) = ?",
            (shift, month),
        ).fetchone()[0]
        return {
            "month": month,
            "sales": round(sales[1], 2),
            "items_sold": sales[0],
            "spent": round(spent, 2),
            "left": round(sales[1] - spent, 2),
        }

    tasks = cursor.execute(
        "SELECT * FROM tasks WHERE task_date = ? ORDER BY is_done, id", (today.isoformat(),)
    ).fetchall()

    result = {
        "today": today.isoformat(),
        "waiting_count": waiting,
        "due": due,
        "low_stock": [dict(r) for r in low],
        "money": {"this_month": money(this_month), "last_month": money(last_month)},
        "tasks": [dict(r) for r in tasks],
    }
    conn.close()
    return result


@router.get("/orders-by-date")
def orders_by_date(month: str = Query(..., pattern=r"^\d{4}-\d{2}$")):
    """Orders due in a month, for the calendar. Declined and cancelled ones are left out."""
    conn = get_connection()
    cursor = conn.cursor()
    orders = _due_orders(
        cursor,
        "status NOT IN ('declined', 'cancelled') AND due_date LIKE ?",
        "delivery_status != 'cancelled' AND due_date LIKE ?",
        (f"{month}%",),
        (f"{month}%",),
    )
    conn.close()
    return orders
