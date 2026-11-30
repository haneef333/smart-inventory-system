import sqlite3

from fastapi import APIRouter, HTTPException

from database import get_connection
from schemas import InventoryItemCreate, InventoryRestock, InventoryUpdate
from stock import convert, money, record_purchase, to_storage

router = APIRouter(prefix="/api/inventory", tags=["inventory"])


def _with_last_purchase(conn, row):
    item = dict(row)
    last = conn.execute(
        "SELECT quantity, unit, cost, purchased_at FROM stock_purchases WHERE inventory_id = ? "
        "ORDER BY id DESC LIMIT 1",
        (item["id"],),
    ).fetchone()
    item["last_purchase"] = dict(last) if last else None
    return item


@router.get("")
def list_inventory():
    conn = get_connection()
    rows = conn.execute("SELECT * FROM inventory ORDER BY item_name").fetchall()
    items = [_with_last_purchase(conn, r) for r in rows]
    conn.close()
    return items


@router.get("/{item_id}/purchases")
def list_purchases(item_id: int):
    conn = get_connection()
    rows = conn.execute(
        "SELECT id, quantity, unit, cost, purchased_at FROM stock_purchases WHERE inventory_id = ? ORDER BY id DESC",
        (item_id,),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@router.post("", status_code=201)
def add_item(item: InventoryItemCreate):
    """A new item: 'sugar 5 kg cost 300' -> Sugar, 5 kg, stock value 300, 60 per kg.
    500 g is stored as 0.5 kg and 250 ml as 0.25 litres."""
    name = item.item_name.strip()
    quantity, unit = to_storage(item.quantity, item.unit or "pcs")
    threshold = convert(item.reorder_threshold, item.unit or "pcs", unit)

    paid = item.total_cost
    if paid is None and item.cost_per_unit:
        paid = convert(1, unit, item.unit or unit) * item.cost_per_unit * quantity  # price per gram -> per kg

    conn = get_connection()
    cursor = conn.cursor()
    # "sugar" and "Sugar " are the same item
    if cursor.execute("SELECT 1 FROM inventory WHERE LOWER(TRIM(item_name)) = LOWER(?)", (name,)).fetchone():
        conn.close()
        raise HTTPException(status_code=409, detail=f"{name} is already in your inventory. Add to its stock instead.")
    try:
        cursor.execute(
            """
            INSERT INTO inventory
            (item_name, category, quantity, unit, cost_per_unit, reorder_threshold, stock_value, total_spent)
            VALUES (?, ?, 0, ?, 0, ?, 0, 0)
            """,
            (name, item.category, unit, round(threshold, 6)),
        )
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=409, detail=f"{name} is already in your inventory. Add to its stock instead.")

    row = cursor.execute("SELECT * FROM inventory WHERE id = ?", (cursor.lastrowid,)).fetchone()
    if quantity > 0:
        record_purchase(cursor, row, quantity, paid)
    elif item.cost_per_unit:
        cursor.execute("UPDATE inventory SET cost_per_unit = ? WHERE id = ?", (item.cost_per_unit, row["id"]))
    conn.commit()
    saved = _with_last_purchase(conn, cursor.execute("SELECT * FROM inventory WHERE id = ?", (row["id"],)).fetchone())
    conn.close()
    return saved


@router.patch("/{item_id}/restock")
def restock_item(item_id: int, payload: InventoryRestock):
    """Bought more: 'sugar 5 kg cost 500' on top of 4 kg that cost 400 -> 9 kg, 900."""
    conn = get_connection()
    cursor = conn.cursor()
    row = cursor.execute("SELECT * FROM inventory WHERE id = ?", (item_id,)).fetchone()
    if row is None:
        conn.close()
        raise HTTPException(status_code=404, detail="Item not found.")

    added = convert(payload.add_quantity, payload.unit or row["unit"], row["unit"])
    record_purchase(cursor, row, added, payload.total_cost)
    conn.commit()
    saved = _with_last_purchase(conn, cursor.execute("SELECT * FROM inventory WHERE id = ?", (item_id,)).fetchone())
    conn.close()
    return saved


@router.patch("/{item_id}")
def update_item(item_id: int, payload: InventoryUpdate):
    """Corrections. A new stock count or price per unit revalues what's on the shelf;
    'spent so far' never changes here, because no money was paid."""
    conn = get_connection()
    cursor = conn.cursor()
    row = cursor.execute("SELECT * FROM inventory WHERE id = ?", (item_id,)).fetchone()
    if row is None:
        conn.close()
        raise HTTPException(status_code=404, detail="Item not found.")

    quantity = row["quantity"] if payload.quantity is None else payload.quantity
    price = row["cost_per_unit"] if payload.cost_per_unit is None else payload.cost_per_unit
    changes = {
        "item_name": (payload.item_name or row["item_name"]).strip(),
        "category": row["category"] if payload.category is None else payload.category,
        "reorder_threshold": row["reorder_threshold"] if payload.reorder_threshold is None else payload.reorder_threshold,
        "quantity": round(quantity or 0, 6),
        "cost_per_unit": round(price or 0, 4),
        "stock_value": money(max(quantity or 0, 0) * (price or 0)),
    }
    clash = cursor.execute(
        "SELECT 1 FROM inventory WHERE LOWER(TRIM(item_name)) = LOWER(?) AND id != ?", (changes["item_name"], item_id)
    ).fetchone()
    if clash:
        conn.close()
        raise HTTPException(status_code=409, detail=f"Another item is already called {changes['item_name']}.")
    try:
        cursor.execute(
            "UPDATE inventory SET item_name = ?, category = ?, reorder_threshold = ?, quantity = ?, "
            "cost_per_unit = ?, stock_value = ? WHERE id = ?",
            (*changes.values(), item_id),
        )
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=409, detail=f"Another item is already called {changes['item_name']}.")
    if changes["item_name"] != row["item_name"]:
        # recipes refer to ingredients by name
        cursor.execute("UPDATE recipes SET ingredient_name = ? WHERE ingredient_name = ?", (changes["item_name"], row["item_name"]))
        cursor.execute("UPDATE stock_purchases SET item_name = ? WHERE inventory_id = ?", (changes["item_name"], item_id))
    conn.commit()
    saved = _with_last_purchase(conn, cursor.execute("SELECT * FROM inventory WHERE id = ?", (item_id,)).fetchone())
    conn.close()
    return saved


@router.delete("/{item_id}")
def delete_item(item_id: int):
    conn = get_connection()
    cursor = conn.cursor()

    row = cursor.execute(
        "SELECT id FROM inventory WHERE id = ?", (item_id,)
    ).fetchone()
    if row is None:
        conn.close()
        raise HTTPException(status_code=404, detail="Item not found.")

    cursor.execute("DELETE FROM inventory WHERE id = ?", (item_id,))
    conn.commit()
    conn.close()
    return {"deleted": item_id}
