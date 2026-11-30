import HubPage from '../components/HubPage'
import { useOnlineOrderSummary } from '../hooks/useOnlineOrderSummary'
import OnlineOrders from './OnlineOrders'
import Orders from './Orders'

// Orders = Online (from the website) | Walk-in (at the counter)
export default function OrdersHub({ user }) {
  const isAdmin = !user || user.role === 'admin'
  const summary = useOnlineOrderSummary()
  return (
    <HubPage
      title="Orders"
      tabs={[
        { key: 'online', label: 'Online', badge: summary.new, hidden: !isAdmin, element: <OnlineOrders /> },
        { key: 'walkin', label: 'Walk-in', element: <Orders /> },
      ]}
    />
  )
}
