import { useState } from 'react'
import { createRoot } from 'react-dom/client'

function Application() {
  const [ready, setReady] = useState(false)
  return (
    <main>
      <h1>Application starter</h1>
      <button id="starter-check" onClick={() => setReady(true)}>Check application</button>
      {ready && <p id="starter-result" role="status">Application ready</p>}
    </main>
  )
}

const mount = document.getElementById('root')
if (!mount) throw new Error('Application mount is missing')
createRoot(mount).render(<Application />)
