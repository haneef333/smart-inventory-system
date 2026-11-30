from pydantic import BaseModel, Field
from typing import Literal, Optional


class InventoryItemCreate(BaseModel):
    item_name: str = Field(min_length=1, max_length=80)
    category: Optional[str] = None
    quantity: float = Field(default=0, ge=0)
    unit: Optional[str] = None           # kg, g, l, ml, pcs... grams and ml are stored as kg and litres
    total_cost: Optional[float] = Field(default=None, ge=0)     # what was paid for this quantity
    cost_per_unit: Optional[float] = Field(default=None, ge=0)  # or the price per unit instead
    reorder_threshold: float = Field(default=10, ge=0)          # in the same unit as quantity


class InventoryRestock(BaseModel):
    add_quantity: float = Field(gt=0)
    unit: Optional[str] = None           # 500 g added to a kg item adds 0.5 kg
    total_cost: Optional[float] = Field(default=None, ge=0)     # what was paid for it


class InventoryUpdate(BaseModel):
    """Fix an item: rename it, correct a stock count or set the price per unit."""
    item_name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    category: Optional[str] = None
    quantity: Optional[float] = Field(default=None, ge=0)
    cost_per_unit: Optional[float] = Field(default=None, ge=0)
    reorder_threshold: Optional[float] = Field(default=None, ge=0)


class RecipeCreate(BaseModel):
    product_name: str
    ingredient_name: str
    quantity_needed: float
    unit: Optional[str] = None


class OrderCreate(BaseModel):
    product_name: str
    order_quantity: int
    selling_price: float
    customer_name: Optional[str] = None
    due_date: Optional[str] = None
    payment_method: str = "cash"  # "cash" or "online"


class OrderStatusUpdate(BaseModel):
    delivery_status: Optional[str] = None
    payment_status: Optional[str] = None


class ExpenseCreate(BaseModel):
    description: str
    category: str
    amount: float


class ShoppingListItem(BaseModel):
    product_name: str
    quantity: int


class ShoppingListRequest(BaseModel):
    items: list[ShoppingListItem] = []
    include_low_stock: bool = True


class TaskCreate(BaseModel):
    task_date: str  # 'YYYY-MM-DD'
    title: str


class TaskUpdate(BaseModel):
    is_done: Optional[bool] = None
    title: Optional[str] = None


# --- Online orders (sent by the storefront app) ---

class OnlineOrderItemIn(BaseModel):
    product_name: str  # must match recipes.product_name
    display_name: Optional[str] = None  # name shown on the storefront menu, with size/flavour
    quantity: int = Field(ge=1, le=50)
    unit_price: float = Field(ge=0)
    recipe_scale: float = Field(default=1, gt=0, le=10)  # 2 kg cake = 2 x the recipe
    details: Optional[str] = None  # occasion, message on the cake, candles
    photo_url: Optional[str] = None  # customer's reference design


class OnlineOrderIn(BaseModel):
    external_id: str = Field(min_length=1, max_length=40)  # storefront order number
    customer_name: str
    customer_phone: str
    customer_email: Optional[str] = None
    fulfilment: Literal["pickup", "delivery"] = "pickup"
    address: Optional[str] = None
    due_date: str  # 'YYYY-MM-DD'
    time_slot: Optional[str] = None
    payment_method: Literal["cash", "online"] = "cash"
    notes: Optional[str] = None
    delivery_fee: float = 0
    coupon_code: Optional[str] = None
    discount: float = Field(default=0, ge=0)
    total: float = 0
    items: list[OnlineOrderItemIn] = Field(min_length=1)


class OnlineOrderDecline(BaseModel):
    reason: Optional[str] = None


class OnlineOrderStatusUpdate(BaseModel):
    status: Optional[Literal["baking", "ready", "completed"]] = None
    payment_status: Optional[Literal["paid", "unpaid"]] = None


class OwnerLogin(BaseModel):
    password: str
    email: Optional[str] = None  # leave empty for the owner (admin) password login


class SignupBody(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(max_length=200)
    password: str = Field(min_length=8, max_length=128)
