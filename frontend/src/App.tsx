import { useEffect, useState } from 'react'
import './App.css'

function App() {
  const [apiStatus, setApiStatus] = useState<'loading' | 'ok' | 'error'>('loading')

  useEffect(() => {
    fetch('/api/v1/health')
      .then((response) => {
        if (!response.ok) throw new Error('API unavailable')
        setApiStatus('ok')
      })
      .catch(() => setApiStatus('error'))
  }, [])

  return (
    <main className="foodrush-shell">
      <section className="foodrush-card">
        <p className="foodrush-kicker">FoodRush</p>
        <h1>Технический каркас готов</h1>
        <p>React, FastAPI и PostgreSQL подготовлены для дальнейшей реализации.</p>
        <div className="foodrush-status">
          API: {apiStatus === 'loading' ? 'проверка...' : apiStatus === 'ok' ? 'доступен' : 'недоступен'}
        </div>
      </section>
    </main>
  )
}

export default App
