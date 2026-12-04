import { useQuery } from '@tanstack/react-query'

async function fetchHealth() {
  const response = await fetch('/api/v1/health')
  if (!response.ok) throw new Error('API unavailable')
  return response.json() as Promise<{ status: string; db: string }>
}

// Catalog placeholder until stage 3
function App() {
  const { isPending, isSuccess } = useQuery({ queryKey: ['health'], queryFn: fetchHealth })

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Рестораны</h1>
      <p className="mt-2 text-stone-600">Каталог появится на этапе 3.</p>
      <p className="mt-6 text-sm text-stone-500">
        API: {isPending ? 'проверка…' : isSuccess ? 'доступен' : 'недоступен'}
      </p>
    </div>
  )
}

export default App
