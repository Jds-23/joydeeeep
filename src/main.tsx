import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { NuqsAdapter } from 'nuqs/adapters/react'
// Import the generated route tree
import { routeTree } from './routeTree.gen'
import { remix } from './lib/remix/store'

// Apply the visitor's saved remix CSS before the first paint.
remix.boot()

// Create a new router instance
const router = createRouter({ routeTree })

// Register the router instance for type safety
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

// Render the app
const rootElement = document.getElementById('root')!
if (!rootElement.innerHTML) {
  const root = createRoot(rootElement)
  root.render(
    <StrictMode>
      <NuqsAdapter>
        <RouterProvider router={router} />
      </NuqsAdapter>
    </StrictMode>,
  )
}
