import { lazy } from 'react'
import { createBrowserRouter } from 'react-router'
import { Layout } from './components/Layout.tsx'
import { NotFoundPage } from './components/NotFoundPage.tsx'
import { GuestOnly, RequireRole } from './features/auth/RequireRole.tsx'
import { CatalogPage } from './features/catalog/CatalogPage.tsx'
import { RestaurantPage } from './features/catalog/RestaurantPage.tsx'

// Code split by zone (section 16): only the catalog is in the entry chunk; forms, customer,
// manager and admin screens are separate chunks fetched on first visit. <Suspense> is in Layout.
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((module) => ({ default: module[name] })))

const LoginPage = page(() => import('./features/auth/LoginPage.tsx'), 'LoginPage')
const RegisterPage = page(() => import('./features/auth/RegisterPage.tsx'), 'RegisterPage')
const ProfilePage = page(() => import('./features/auth/ProfilePage.tsx'), 'ProfilePage')
const CartPage = page(() => import('./features/cart/CartPage.tsx'), 'CartPage')
const CheckoutPage = page(() => import('./features/orders/CheckoutPage.tsx'), 'CheckoutPage')
const OrdersPage = page(() => import('./features/orders/OrdersPage.tsx'), 'OrdersPage')
const OrderPage = page(() => import('./features/orders/OrderPage.tsx'), 'OrderPage')
const OrdersBoardPage = page(() => import('./features/manager/OrdersBoardPage.tsx'), 'OrdersBoardPage')
const MenuPage = page(() => import('./features/manager/MenuPage.tsx'), 'MenuPage')
const RestaurantSettingsPage = page(() => import('./features/manager/RestaurantSettingsPage.tsx'), 'RestaurantSettingsPage')
const AdminRestaurantsPage = page(() => import('./features/admin/AdminRestaurantsPage.tsx'), 'AdminRestaurantsPage')
const AdminUsersPage = page(() => import('./features/admin/AdminUsersPage.tsx'), 'AdminUsersPage')

// Routes from section 14.1
export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <CatalogPage /> },
      { path: '/restaurants/:id', element: <RestaurantPage /> },
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
        ],
      },
      {
        element: <RequireRole roles={['CUSTOMER', 'MANAGER', 'ADMIN']} />,
        children: [{ path: '/profile', element: <ProfilePage /> }],
      },
      {
        element: <RequireRole roles={['CUSTOMER']} />,
        children: [
          { path: '/cart', element: <CartPage /> },
          { path: '/checkout', element: <CheckoutPage /> },
          { path: '/orders', element: <OrdersPage /> },
          { path: '/orders/:id', element: <OrderPage /> },
        ],
      },
      {
        element: <RequireRole roles={['MANAGER']} />,
        children: [
          { path: '/manager/orders', element: <OrdersBoardPage /> },
          { path: '/manager/menu', element: <MenuPage /> },
          { path: '/manager/restaurant', element: <RestaurantSettingsPage /> },
        ],
      },
      {
        element: <RequireRole roles={['ADMIN']} />,
        children: [
          { path: '/admin/restaurants', element: <AdminRestaurantsPage /> },
          { path: '/admin/users', element: <AdminUsersPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
