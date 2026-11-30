import HubPage from '../components/HubPage'
import Inventory from './Inventory'
import Recipes from './Recipes'
import ShoppingList from './ShoppingList'

// Stock = Inventory | Recipes | Shopping list
export default function StockHub() {
  return (
    <HubPage
      title="Stock"
      tabs={[
        { key: 'inventory', label: 'Inventory', element: <Inventory /> },
        { key: 'recipes', label: 'Recipes', element: <Recipes /> },
        { key: 'shopping', label: 'Shopping list', element: <ShoppingList /> },
      ]}
    />
  )
}
