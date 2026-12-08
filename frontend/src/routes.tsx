import { createBrowserRouter } from 'react-router'
import { ComingSoon } from './components/ComingSoon.tsx'
import { Layout } from './components/Layout.tsx'
import { LoginPage } from './features/auth/LoginPage.tsx'
import { ProfilePage } from './features/auth/ProfilePage.tsx'
import { RegisterPage } from './features/auth/RegisterPage.tsx'
import { GuestOnly, RequireRole } from './features/auth/RequireRole.tsx'
import { CatalogPage } from './features/catalog/CatalogPage.tsx'
import { RestaurantPage } from './features/catalog/RestaurantPage.tsx'
import { MenuPage } from './features/manager/MenuPage.tsx'
import { RestaurantSettingsPage } from './features/manager/RestaurantSettingsPage.tsx'

// Routes from section 14.1; ComingSoon marks screens of later stages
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
          { path: '/cart', element: <ComingSoon title="Корзина" stage={5} /> },
          { path: '/orders', element: <ComingSoon title="Мои заказы" stage={6} /> },
        ],
      },
      {
        element: <RequireRole roles={['MANAGER']} />,
        children: [
          { path: '/manager/orders', element: <ComingSoon title="Заказы" stage={7} /> },
          { path: '/manager/menu', element: <MenuPage /> },
          { path: '/manager/restaurant', element: <RestaurantSettingsPage /> },
        ],
      },
      {
        element: <RequireRole roles={['ADMIN']} />,
        children: [
          { path: '/admin/restaurants', element: <ComingSoon title="Рестораны" stage={8} /> },
          { path: '/admin/users', element: <ComingSoon title="Пользователи" stage={8} /> },
        ],
      },
      { path: '*', element: <ComingSoon title="Страница не найдена" /> },
    ],
  },
])
