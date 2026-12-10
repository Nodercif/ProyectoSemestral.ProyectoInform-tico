// src/index.js
// Punto de entrada del backend: arma la app Express y monta las rutas.
// El frontend (Vite) llama a /api/... y el proxy quita el prefijo /api,
// por eso las rutas se montan en la raíz.

import 'dotenv/config'
import express from 'express'

import authRoutes from './routes/auth.routes.js'
import casosRoutes from './routes/casos.routes.js'
import estudiantesRoutes from './routes/estudiantes.routes.js'
import incidentesRoutes from './routes/incidentes.routes.js'
import involucradosRoutes from './routes/involucrados.routes.js'
import iaRoutes from './routes/ia.routes.js'

const app = express()

app.use(express.json({ limit: '1mb' }))

app.get('/health', (req, res) => res.json({ ok: true }))

app.use('/auth', authRoutes)
app.use('/casos', casosRoutes)
app.use('/estudiantes', estudiantesRoutes)
app.use('/incidentes', incidentesRoutes)
app.use('/incidentes', involucradosRoutes)
app.use('/ia', iaRoutes)

// No levantar el servidor cuando los tests importan la app con supertest
if (process.env.NODE_ENV !== 'test') {
  const PORT = process.env.PORT || 3000
  app.listen(PORT, () => {
    console.log(`Backend escuchando en http://localhost:${PORT}`)
  })
}

export default app
