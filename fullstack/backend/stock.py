"""Units, purchases and usage for inventory items.

Stock is kept in kilograms and litres (500 g is stored as 0.5 kg). Recipes can
still be written in grams and ml; amounts are converted to the stock's unit
whenever an order uses an ingredient.

Money on each item:
  total_spent    everything ever paid for it. Only goes up, when stock is bought.
  stock_value    what the stock on the shelf is worth, at the average price paid.
                 Goes up when you buy and down when orders use the stock.
  cost_per_unit  the average price per kg / litre / piece = stock_value / quantity.

Example: buy 4 kg for 400, then 5 kg for 500 -> 9 kg, stock value 900, spent 900,
100 per kg. Orders use 2 kg -> 7 kg, stock value 700, spent still 900.
"""

UNIT_ALIASES = {
    "kg": "kg", "kgs": "kg", "kilo": "kg", "kilos": "kg", "kilogram": "kg", "kilograms": "kg",
    "g": "g", "gm": "g", "gms": "g", "gr": "g", "gram": "g", "grams": "g",
    "l": "l", "lt": "l", "ltr": "l", "ltrs": "l", "litre": "l", "litres": "l", "liter": "l", "liters": "l",
    "ml": "ml", "millilitre": "ml", "millilitres": "ml", "milliliter": "ml", "milliliters": "ml",
    "pcs": "pcs", "pc": "pcs", "piece": "pcs", "pieces": "pcs", "nos": "pcs", "no": "pcs",
    "packet": "packet", "packets": "packet", "pack": "packet", "packs": "packet",
}

# Small units are stored as the big one: grams as kg, ml as litres
STORAGE_UNIT = {"g": "kg", "ml": "l"}

FACTORS = {("g", "kg"): 0.001, ("kg", "g"): 1000, ("ml", "l"): 0.001, ("l", "ml"): 1000}

# Expense categories (see routers/expenses.py) for stock bought, by inventory category
EXPENSE_CATEGORY = {"packaging": "Packaging"}


def clean_unit(unit):
    u = (unit or "").strip().lower().rstrip(".")
    return UNIT_ALIASES.get(u, u)


def storage_unit(unit):
    u = clean_unit(unit)
    return STORAGE_UNIT.get(u, u)


def convert(quantity, from_unit, to_unit):
    """Convert between grams/kg and ml/litres. Anything else is returned unchanged."""
    a, b = clean_unit(from_unit), clean_unit(to_unit)
    if not a or not b or a == b:
        return quantity
    return quantity * FACTORS.get((a, b), 1)


def to_storage(quantity, unit):
    """(quantity, unit) as it is stored: 500 g -> (0.5, 'kg')."""
    target = storage_unit(unit)
    return convert(quantity, unit, target), target


def money(value):
    return round(float(value or 0), 2)


def average_price(stock_value, quantity, fallback=0):
    return (stock_value / quantity) if quantity and quantity > 0 else (fallback or 0)


def recipe_needs(cursor, product_name, multiplier=1.0):
    """Ingredients for `multiplier` x one recipe, in each ingredient's stock unit.

    Returns (needs, found) where needs maps ingredient -> quantity and found is
    False when the product has no recipe.
    """
    rows = cursor.execute(
        "SELECT r.ingredient_name, r.quantity_needed, r.unit AS recipe_unit, i.unit AS stock_unit "
        "FROM recipes r LEFT JOIN inventory i ON i.item_name = r.ingredient_name "
        "WHERE r.product_name = ?",
        (product_name,),
    ).fetchall()
    needs = {}
    for r in rows:
        stock_unit = r["stock_unit"] or r["recipe_unit"]
        # A recipe line with no unit was written when stock was kept in grams and ml
        recipe_unit = r["recipe_unit"] or {"kg": "g", "l": "ml"}.get(clean_unit(stock_unit), stock_unit)
        amount = convert((r["quantity_needed"] or 0) * multiplier, recipe_unit, stock_unit)
        needs[r["ingredient_name"]] = needs.get(r["ingredient_name"], 0) + amount
    return needs, bool(rows)


def use_stock(cursor, item_name, quantity):
    """Take `quantity` (in the item's stock unit) out for an order.

    Returns the cost of what was used, at the average price."""
    inv = cursor.execute(
        "SELECT quantity, cost_per_unit, stock_value FROM inventory WHERE item_name = ?", (item_name,)
    ).fetchone()
    if inv is None:
        return 0.0
    price = inv["cost_per_unit"] or 0
    new_qty = (inv["quantity"] or 0) - quantity
    new_value = max((inv["stock_value"] or 0) - quantity * price, 0) if new_qty > 1e-9 else 0
    cursor.execute(
        "UPDATE inventory SET quantity = ?, stock_value = ? WHERE item_name = ?",
        (round(new_qty, 6), money(new_value), item_name),
    )
    cursor.execute(
        "INSERT INTO ingredient_usage (ingredient_name, quantity_used) VALUES (?, ?)",
        (item_name, quantity),
    )
    return quantity * price


def record_purchase(cursor, item, quantity, cost, log_expense=True):
    """Add bought stock to an inventory row. `quantity` is in the item's stock unit.

    With a cost: the money is added to stock value and spent so far, and the
    purchase goes to Expenses. Without one, the new stock is valued at the
    current average price and nothing is added to Expenses."""
    qty_before = item["quantity"] or 0
    value_before = item["stock_value"] or 0
    price_before = item["cost_per_unit"] or 0

    paid = money(cost) if cost and cost > 0 else 0
    added_value = paid if paid else quantity * price_before
    new_qty = qty_before + quantity
    new_value = value_before + added_value
    new_price = average_price(new_value, new_qty, price_before)

    expense_id = None
    if paid and log_expense:
        unit = item["unit"] or ""
        category = EXPENSE_CATEGORY.get((item["category"] or "").strip().lower(), "Raw Material")
        cursor.execute(
            "INSERT INTO expenses (description, category, amount) VALUES (?, ?, ?)",
            (f"{item['item_name']} {quantity:g} {unit} (stock)".replace("  ", " "), category, paid),
        )
        expense_id = cursor.lastrowid

    cursor.execute(
        "UPDATE inventory SET quantity = ?, stock_value = ?, total_spent = ?, cost_per_unit = ? WHERE id = ?",
        (round(new_qty, 6), money(new_value), money((item["total_spent"] or 0) + paid), round(new_price, 4), item["id"]),
    )
    cursor.execute(
        "INSERT INTO stock_purchases (inventory_id, item_name, quantity, unit, cost, expense_id) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (item["id"], item["item_name"], quantity, item["unit"], paid, expense_id),
    )
    return {"quantity": round(new_qty, 6), "stock_value": money(new_value), "cost_per_unit": round(new_price, 4)}
