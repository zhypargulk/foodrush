import { useQuery } from '@tanstack/react-query'
import './App.css'

async function fetchHealth() {
  const response = await fetch('/api/v1/health')
  if (!response.ok) throw new Error('API unavailable')
  return response.json() as Promise<{ status: string; db: string }>
}

function App() {
  const { isPending, isSuccess } = useQuery({ queryKey: ['health'], queryFn: fetchHealth })

  return (
    <main className="foodrush-shell">
      <section className="foodrush-card">
        <p className="foodrush-kicker">FoodRush</p>
        <h1>Технический каркас готов</h1>
        <p>React, FastAPI и PostgreSQL подготовлены для дальнейшей реализации.</p>
        <div className="foodrush-status">
          API: {isPending ? 'проверка...' : isSuccess ? 'доступен' : 'недоступен'}
        </div>
      </section>
    </main>
  )
}

export default App
