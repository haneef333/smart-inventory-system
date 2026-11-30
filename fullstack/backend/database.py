import os
import re
import sqlite3
import threading
from contextvars import ContextVar

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "inventory.db")  # the admin's database (your existing data)
USERS_DIR = os.path.join(DATA_DIR, "users")       # one empty-to-start database per customer account

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(USERS_DIR, exist_ok=True)

# Which database the current request should use. The login middleware sets this
# for every request, so all the routers keep calling get_connection() unchanged.
_current_db: ContextVar[str] = ContextVar("current_db", default=DB_PATH)

ADMIN_ID = "admin"
_USER_ID_RE = re.compile(r"^[0-9a-f]{32}$")
_ready: set[str] = set()
_ready_lock = threading.Lock()


def user_db_path(uid: str) -> str:
    if uid == ADMIN_ID:
        return DB_PATH
    if not _USER_ID_RE.match(uid or ""):
        raise ValueError("bad user id")
    return os.path.join(USERS_DIR, f"{uid}.db")


def use_user_db(uid: str) -> None:
    """Point the rest of this request at this person's database (creating it the first time)."""
    path = user_db_path(uid)
    if uid != ADMIN_ID and uid not in _ready:
        with _ready_lock:
            if uid not in _ready:
                init_schema(path)
                _create_empty_demand_table(path)
                _ready.add(uid)
    _current_db.set(path)


def _create_empty_demand_table(db_path):
    """New accounts start with no sales history, so the Forecast page has an (empty) table to read."""
    conn = get_connection(db_path)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS daily_product_demand_clean (Date TEXT, Item TEXT, quantity_sold INTEGER)"
    )
    conn.commit()
    conn.close()


def get_connection(db_path=None):
    conn = sqlite3.connect(db_path or _current_db.get(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def table_exists(cursor, table_name):
    cursor.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
        (table_name,),
    )
    return cursor.fetchone() is not None


def init_schema(db_path=None):
    """Create base tables if they don't already exist. Safe to call repeatedly."""
    conn = get_connection(db_path)
    cursor = conn.cursor()

    # Stock is kept in kg, litres or pieces. cost_per_unit is the average price paid
    # per unit; stock_value is what the stock on hand is worth at that price;
    # total_spent is everything ever paid for the item (see stock.py).
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS inventory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_name TEXT NOT NULL UNIQUE,
        category TEXT,
        quantity REAL,
        unit TEXT,
        cost_per_unit REAL,
        reorder_threshold REAL DEFAULT 10,
        stock_value REAL DEFAULT 0,
        total_spent REAL DEFAULT 0
    )
    """)

    # Every time stock is bought: how much, what was paid, and the expense it created
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS stock_purchases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        inventory_id INTEGER,
        item_name TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit TEXT,
        cost REAL DEFAULT 0,
        expense_id INTEGER,
        purchased_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS recipes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_name TEXT NOT NULL,
        ingredient_name TEXT NOT NULL,
        quantity_needed REAL,
        unit TEXT
    )
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_name TEXT NOT NULL,
        quantity INTEGER,
        selling_price REAL,
        order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        customer_name TEXT,
        due_date TEXT,
        delivery_status TEXT DEFAULT 'pending',
        payment_status TEXT DEFAULT 'unpaid'
    )
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        description TEXT NOT NULL,
        category TEXT NOT NULL,
        amount REAL NOT NULL,
        expense_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_name TEXT,
        revenue REAL,
        cost REAL,
        profit REAL,
        sale_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS ingredient_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ingredient_name TEXT,
        quantity_used REAL,
        usage_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_date TEXT NOT NULL,
        title TEXT NOT NULL,
        is_done INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS portfolio_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        image_filename TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    # --- Orders placed by customers on the storefront (MERN app) ---
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS online_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        external_id TEXT NOT NULL UNIQUE,
        customer_name TEXT,
        customer_phone TEXT,
        customer_email TEXT,
        fulfilment TEXT DEFAULT 'pickup',
        address TEXT,
        due_date TEXT,
        time_slot TEXT,
        payment_method TEXT DEFAULT 'cash',
        payment_status TEXT DEFAULT 'unpaid',
        notes TEXT,
        delivery_fee REAL DEFAULT 0,
        coupon_code TEXT,
        discount REAL DEFAULT 0,
        total REAL DEFAULT 0,
        status TEXT DEFAULT 'new',
        status_note TEXT,
        received_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        decided_at TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        callback_state TEXT DEFAULT 'none',
        callback_attempts INTEGER DEFAULT 0,
        callback_error TEXT,
        callback_at TIMESTAMP
    )
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS online_order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        online_order_id INTEGER NOT NULL REFERENCES online_orders(id) ON DELETE CASCADE,
        product_name TEXT NOT NULL,
        display_name TEXT,
        quantity INTEGER NOT NULL,
        unit_price REAL NOT NULL,
        recipe_scale REAL DEFAULT 1,
        details TEXT,
        photo_url TEXT
    )
    """)

    conn.commit()
    _migrate_orders_columns(cursor, conn)
    # Databases created before cake options, coupons and time slots get the new columns
    _add_missing_columns(cursor, conn, "online_orders", {
        "time_slot": "TEXT", "coupon_code": "TEXT", "discount": "REAL DEFAULT 0",
    })
    _add_missing_columns(cursor, conn, "online_order_items", {
        "recipe_scale": "REAL DEFAULT 1", "details": "TEXT", "photo_url": "TEXT",
    })
    _migrate_inventory(cursor, conn)
    conn.close()


def _migrate_inventory(cursor, conn):
    """Bring older inventory tables up to date. Safe to run every time.

    1. Add stock value and spent-so-far, starting from quantity x price.
    2. Store grams as kg and ml as litres: 20000 g at 0.06 a gram becomes
       20 kg at 60 a kg. The money doesn't change."""
    from stock import UNIT_ALIASES, clean_unit, storage_unit

    existing = {row[1] for row in cursor.execute("PRAGMA table_info(inventory)").fetchall()}
    if "stock_value" not in existing:
        cursor.execute("ALTER TABLE inventory ADD COLUMN stock_value REAL DEFAULT 0")
        cursor.execute("ALTER TABLE inventory ADD COLUMN total_spent REAL DEFAULT 0")
        cursor.execute(
            "UPDATE inventory SET stock_value = ROUND(MAX(COALESCE(quantity, 0), 0) * COALESCE(cost_per_unit, 0), 2)"
        )
        cursor.execute("UPDATE inventory SET total_spent = stock_value")

    rows = cursor.execute("SELECT id, quantity, unit, cost_per_unit, reorder_threshold FROM inventory").fetchall()
    for r in rows:
        unit = clean_unit(r["unit"])
        target = storage_unit(unit)
        if target != unit:  # grams or ml
            cursor.execute(
                "UPDATE inventory SET quantity = ?, unit = ?, cost_per_unit = ?, reorder_threshold = ? WHERE id = ?",
                (
                    round((r["quantity"] or 0) / 1000, 6),
                    target,
                    round((r["cost_per_unit"] or 0) * 1000, 4),
                    round((r["reorder_threshold"] or 0) / 1000, 6),
                    r["id"],
                ),
            )
        elif (r["unit"] or "").strip().lower() in UNIT_ALIASES and r["unit"] != unit:
            cursor.execute("UPDATE inventory SET unit = ? WHERE id = ?", (unit, r["id"]))  # "Kgs" -> "kg"
    conn.commit()


def _add_missing_columns(cursor, conn, table, columns):
    existing = {row[1] for row in cursor.execute(f"PRAGMA table_info({table})").fetchall()}
    for name, col_type in columns.items():
        if name not in existing:
            cursor.execute(f"ALTER TABLE {table} ADD COLUMN {name} {col_type}")
    conn.commit()


def _migrate_orders_columns(cursor, conn):
    """Add bakery-workflow columns to a pre-existing orders table, if missing."""
    cursor.execute("PRAGMA table_info(orders)")
    existing_cols = {row["name"] for row in cursor.fetchall()}

    new_cols = {
        "customer_name": "TEXT",
        "due_date": "TEXT",
        "delivery_status": "TEXT DEFAULT 'pending'",
        "payment_status": "TEXT DEFAULT 'unpaid'",
        "payment_method": "TEXT DEFAULT 'cash'",
        # Links an order row back to the storefront order it came from (NULL for walk-in orders)
        "online_order_id": "INTEGER",
    }

    for col_name, col_def in new_cols.items():
        if col_name not in existing_cols:
            cursor.execute(f"ALTER TABLE orders ADD COLUMN {col_name} {col_def}")

    conn.commit()
