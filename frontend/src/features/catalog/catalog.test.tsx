import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { apiError, mockApi, renderApp } from '../../test/render'
import { burgerMenu, burgerPoint, cart, customer, emptyCart, manager, page, pizza, pizzaMenu, pizzaRoma, sushiGo } from '../../test/fixtures'
import { CatalogPage } from './CatalogPage'
import { RestaurantPage } from './RestaurantPage'

const restaurantRoutes = [{ path: '/restaurants/:id', element: <RestaurantPage /> }]

describe('CatalogPage', () => {
  it('lists restaurants and marks those not taking orders', async () => {
    mockApi()
      .get('/cuisines', ['Американская', 'Итальянская', 'Японская'])
      .get(/^\/restaurants\?/, page([burgerPoint, pizzaRoma, sushiGo]))
    renderApp(<CatalogPage />)

    expect(await screen.findByText('Найдено: 3')).toBeInTheDocument()
    const sushi = screen.getByRole('link', { name: /Sushi Go/ })
    expect(sushi).toHaveTextContent('Не принимает заказы')
    expect(sushi).toHaveAttribute('href', '/restaurants/r-sushi')
    expect(screen.getByRole('link', { name: /Burger Point/ })).toHaveTextContent('Принимает заказы')
    expect(await screen.findByRole('button', { name: 'Итальянская' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Все кухни' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('searches after typing stops and keeps filters in the URL', async () => {
    const api = mockApi()
      .get('/cuisines', ['Итальянская'])
      .get(/^\/restaurants\?/, page([burgerPoint, pizzaRoma]))
      .on('GET', /q=roma/, { body: page([pizzaRoma]) })
    const { user, router } = renderApp(<CatalogPage />)
    await screen.findByText('Найдено: 2')

    await user.type(screen.getByRole('searchbox', { name: 'Поиск' }), 'roma')
    expect(await screen.findByText('Найдено: 1')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?q=roma')
    // One request for the finished word, not one per keystroke
    expect(api.sent('GET', '/restaurants?').filter((c) => c.path.includes('q='))).toHaveLength(1)

    await user.click(await screen.findByRole('button', { name: 'Итальянская' }))
    await waitFor(() => expect(router.state.location.search).toBe('?q=roma&cuisine=%D0%98%D1%82%D0%B0%D0%BB%D1%8C%D1%8F%D0%BD%D1%81%D0%BA%D0%B0%D1%8F'))
    expect(screen.getByRole('button', { name: 'Итальянская' })).toHaveAttribute('aria-pressed', 'true')
    // A second click on the active chip clears the filter
    await user.click(screen.getByRole('button', { name: 'Итальянская' }))
    await waitFor(() => expect(router.state.location.search).toBe('?q=roma'))
    await user.click(screen.getByRole('checkbox', { name: 'Только принимающие заказы' }))
    await waitFor(() => expect(api.calls.at(-1)?.path).toContain('accepting=true'))
  })

  it('offers to reset filters when nothing matches', async () => {
    mockApi().get('/cuisines', []).get(/^\/restaurants\?/, page([])).on('GET', /^\/restaurants\?page=1&page_size=12$/, { body: page([burgerPoint]) })
    const { user, router } = renderApp(<CatalogPage />, { url: '/?q=zzz' })

    expect(await screen.findByText('Ничего не нашлось')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Сбросить фильтры' }))
    expect(await screen.findByText('Найдено: 1')).toBeInTheDocument()
    expect(router.state.location.search).toBe('')
    expect(screen.getByRole('searchbox')).toHaveValue('')
  })

  it('says so when the platform has no restaurants yet', async () => {
    mockApi().get('/cuisines', []).get(/^\/restaurants\?/, page([]))
    renderApp(<CatalogPage />)
    expect(await screen.findByText('Рестораны пока не добавлены')).toBeInTheDocument()
  })

  it('pages through results', async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => ({ ...burgerPoint, id: `r${i}`, name: `R${i}` }))
    mockApi()
      .get('/cuisines', [])
      .get(/^\/restaurants\?page=1/, page(twelve, 13))
      .get(/^\/restaurants\?page=2/, page([{ ...pizzaRoma, name: 'Last' }], 13, 2))
    const { user, router } = renderApp(<CatalogPage />)

    await user.click(await screen.findByRole('button', { name: 'Вперёд' }))
    expect(await screen.findByText('Last')).toBeInTheDocument()
    expect(screen.getByText('2 из 2')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?page=2')
    await user.click(screen.getByRole('button', { name: 'Назад' }))
    expect(await screen.findByText('R0')).toBeInTheDocument()
  })

  it('shows an error when the API is down', async () => {
    mockApi().get('/cuisines', []).on('GET', /^\/restaurants\?/, apiError(500, 'INTERNAL_ERROR'))
    renderApp(<CatalogPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Что-то пошло не так')
  })
})

describe('RestaurantPage', () => {
  it('shows the menu; guests are sent to log in and back', async () => {
    mockApi().get('/restaurants/r-burger', { ...burgerMenu, menu: [burgerMenu.menu[0], { ...burgerMenu.menu[1], is_available: false }] })
    renderApp(restaurantRoutes, { url: '/restaurants/r-burger' })

    expect(await screen.findByRole('heading', { name: 'Burger Point' })).toBeInTheDocument()
    const burgerRow = screen.getByRole('heading', { name: 'Бургер' }).closest('li')!
    expect(within(burgerRow).getByRole('link', { name: 'В корзину' })).toHaveAttribute('href', '/login?next=%2Frestaurants%2Fr-burger')
    const saladRow = screen.getByRole('heading', { name: 'Салат' }).closest('li')!
    expect(saladRow).toHaveTextContent('Недоступно')
    expect(within(saladRow).queryByRole('link')).not.toBeInTheDocument()
  })

  it('lets a customer add dishes and shows how many are in the cart', async () => {
    const api = mockApi()
      .get('/restaurants/r-burger', burgerMenu)
      .get('/cart', emptyCart)
      .on('POST', '/cart/items', { body: cart({ items: [cart().items[0]] }) })
    const { user } = renderApp(restaurantRoutes, { url: '/restaurants/r-burger', user: customer })

    const burgerRow = (await screen.findByRole('heading', { name: 'Бургер' })).closest('li')!
    await user.click(within(burgerRow).getByRole('button', { name: 'В корзину' }))
    expect(await within(burgerRow).findByText('В корзине: 2')).toBeInTheDocument()
    expect(api.sent('POST', '/cart/items')[0].body).toEqual({ dish_id: 'd-burger', quantity: 1, replace_cart: false })
  })

  it('asks before switching restaurants and retries with replace_cart (scenario C)', async () => {
    const api = mockApi()
      .get('/restaurants/r-pizza', pizzaMenu)
      .get('/cart', cart())
      .on('POST', '/cart/items', (call) =>
        (call.body as { replace_cart: boolean }).replace_cart
          ? { body: cart({ restaurant: { id: 'r-pizza', name: 'Pizza Roma', can_order: true }, items: [{ dish_id: pizza.id, name: 'Пицца', image_url: null, unit_price_minor: 20000, quantity: 1, line_total_minor: 20000, is_available: true }], total_minor: 20000 }) }
          : apiError(409, 'CART_RESTAURANT_CONFLICT', { current_restaurant: { id: 'r-burger', name: 'Burger Point' } }),
      )
    const { user } = renderApp(restaurantRoutes, { url: '/restaurants/r-pizza', user: customer })

    await user.click(await screen.findByRole('button', { name: 'В корзину' }))
    const dialog = await screen.findByRole('dialog', { name: 'Начать новую корзину?' })
    expect(dialog).toHaveTextContent('«Burger Point»')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument() // the conflict is not an error banner

    await user.click(within(dialog).getByRole('button', { name: 'Нет, оставить' }))
    expect(screen.queryByRole('heading', { name: 'Начать новую корзину?' })).not.toBeInTheDocument()
    expect(api.sent('POST', '/cart/items')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'В корзину' }))
    await user.click(await screen.findByRole('button', { name: 'Да, очистить и добавить' }))
    expect(await screen.findByText('В корзине: 1')).toBeInTheDocument()
    expect(api.sent('POST', '/cart/items').map((c) => (c.body as { replace_cart: boolean }).replace_cart)).toEqual([false, false, true])
  })

  it('shows other add-to-cart errors as a banner', async () => {
    mockApi()
      .get('/restaurants/r-burger', burgerMenu)
      .get('/cart', emptyCart)
      .on('POST', '/cart/items', apiError(409, 'DISH_UNAVAILABLE', { dish_ids: ['d-burger'] }))
    const { user } = renderApp(restaurantRoutes, { url: '/restaurants/r-burger', user: customer })
    await user.click((await screen.findAllByRole('button', { name: 'В корзину' }))[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('Некоторые блюда больше недоступны')
  })

  it('hides ordering when the restaurant is not accepting orders', async () => {
    mockApi().get('/restaurants/r-sushi', { ...sushiGo, menu: [burgerMenu.menu[0]] }).get('/cart', emptyCart)
    renderApp(restaurantRoutes, { url: '/restaurants/r-sushi', user: customer })
    expect(await screen.findByText(/Ресторан сейчас не принимает заказы/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'В корзину' })).not.toBeInTheDocument()
  })

  it('offers no cart button to staff', async () => {
    mockApi().get('/restaurants/r-burger', burgerMenu)
    renderApp(restaurantRoutes, { url: '/restaurants/r-burger', user: manager })
    await screen.findByRole('heading', { name: 'Бургер' })
    expect(screen.queryByRole('button', { name: 'В корзину' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'В корзину' })).not.toBeInTheDocument()
  })

  it('handles an unknown or hidden restaurant', async () => {
    mockApi().on('GET', '/restaurants/gone', apiError(404, 'RESTAURANT_NOT_FOUND'))
    renderApp(restaurantRoutes, { url: '/restaurants/gone' })
    expect(await screen.findByRole('heading', { name: 'Ресторан не найден' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Все рестораны' })).toHaveAttribute('href', '/')
  })

  it('shows an empty menu', async () => {
    mockApi().get('/restaurants/r-burger', { ...burgerMenu, menu: [] })
    renderApp(restaurantRoutes, { url: '/restaurants/r-burger' })
    expect(await screen.findByText('Меню пока пустое')).toBeInTheDocument()
  })

  it('shows a server error', async () => {
    mockApi().on('GET', '/restaurants/r-burger', apiError(500, 'INTERNAL_ERROR'))
    renderApp(restaurantRoutes, { url: '/restaurants/r-burger' })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
