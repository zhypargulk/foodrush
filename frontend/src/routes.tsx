import { createBrowserRouter } from 'react-router'
import App from './App.tsx'

// Role zones (section 14.1) are added here stage by stage
export const router = createBrowserRouter([
  { path: '/', element: <App /> },
])
