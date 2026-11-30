from fastapi import APIRouter, HTTPException

from database import get_connection
from schemas import OrderCreate, OrderStatusUpdate
from stock import recipe_needs, use_stock

router = APIRouter(prefix="/api/orders", tags=["orders"])


@router.get("")
def list_orders():
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM orders ORDER BY order_date DESC"
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@router.post("", status_code=201)
def place_order(order: OrderCreate):
    conn = get_connection()
    cursor = conn.cursor()

    # Recipes can be in grams; stock is in kg, so amounts are converted first
    needed_map, found = recipe_needs(cursor, order.product_name, order.order_quantity)
    if not found:
        conn.close()
        raise HTTPException(
            status_code=400, detail=f"No recipe found for '{order.product_name}'."
        )

    # --- Check stock availability for every ingredient first ---
    shortages = []
    for ingredient, quantity_needed in needed_map.items():
        inv_row = cursor.execute(
            "SELECT quantity, unit FROM inventory WHERE item_name = ?",
            (ingredient,),
        ).fetchone()

        if inv_row is None:
            shortages.append(f"{ingredient} does not exist in inventory.")
            continue

        if inv_row["quantity"] < quantity_needed - 1e-9:
            unit = inv_row["unit"] or ""
            shortages.append(
                f"Not enough stock for {ingredient}. Available: {inv_row['quantity']:g} {unit}, needed: {quantity_needed:g} {unit}"
            )

    if shortages:
        conn.close()
        raise HTTPException(status_code=409, detail=shortages)

    # --- Deduct stock (its value goes down at the average price), log usage, compute cost ---
    total_cost = 0.0
    for ingredient, quantity_needed in needed_map.items():
        total_cost += use_stock(cursor, ingredient, quantity_needed)

    revenue = order.selling_price * order.order_quantity
    profit = revenue - total_cost

    cursor.execute(
        """
        INSERT INTO orders (product_name, quantity, selling_price, customer_name, due_date, payment_method)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            order.product_name,
            order.order_quantity,
            order.selling_price,
            order.customer_name,
            order.due_date,
            order.payment_method,
        ),
    )

    cursor.execute(
        """
        INSERT INTO sales (product_name, revenue, cost, profit)
        VALUES (?, ?, ?, ?)
        """,
        (order.product_name, revenue, total_cost, profit),
    )

    conn.commit()
    conn.close()

    return {
        "product_name": order.product_name,
        "quantity": order.order_quantity,
        "total_cost": round(total_cost, 2),
        "revenue": round(revenue, 2),
        "profit": round(profit, 2),
    }


@router.patch("/{order_id}/status")
def update_order_status(order_id: int, update: OrderStatusUpdate):
    conn = get_connection()
    cursor = conn.cursor()

    existing = cursor.execute(
        "SELECT * FROM orders WHERE id = ?", (order_id,)
    ).fetchone()
    if existing is None:
        conn.close()
        raise HTTPException(status_code=404, detail="Order not found.")

    delivery_status = update.delivery_status or existing["delivery_status"]
    payment_status = update.payment_status or existing["payment_status"]

    cursor.execute(
        "UPDATE orders SET delivery_status = ?, payment_status = ? WHERE id = ?",
        (delivery_status, payment_status, order_id),
    )
    conn.commit()
    conn.close()

    return {"id": order_id, "delivery_status": delivery_status, "payment_status": payment_status}
