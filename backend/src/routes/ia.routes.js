// src/routes/ia.routes.js
// Endpoints del agente de IA local (Ollama + Qwen3).
//
// GET  /ia/estado      → ¿Ollama está corriendo y el modelo descargado?
// POST /ia/sugerencia  → el agente clasifica el relato del incidente (no guarda nada)
// POST /ia/aplicar     → el funcionario acepta la sugerencia: crea el caso,
//                        le asocia el incidente y registra las acciones sugeridas

import { Router } from 'express'
import authenticate from '../middlewares/authenticate.js'
import { authorize, ROLES } from '../middlewares/authorize.js'
import { sugerirClasificacion, estadoIA, ACCIONES } from '../services/agenteService.js'
import * as casoService from '../services/casoService.js'
import prisma from '../config/prisma.js'

const router = Router()
router.use(authenticate)

const ROLES_IA = [ROLES.ADMINISTRADOR, ROLES.ENCARGADO_CONVIVENCIA]

router.get('/estado', async (req, res) => {
  res.json(await estadoIA())
})

router.post('/sugerencia', authorize(...ROLES_IA), async (req, res) => {
  try {
    const sugerencia = await sugerirClasificacion(req.body)
    res.json({ data: sugerencia })
  } catch (error) {
    if (error.tipo === 'VALIDACION') {
      return res.status(400).json({ mensaje: 'Error de validación.', errores: error.errores })
    }
    if (error.tipo === 'IA_NO_DISPONIBLE' || error.tipo === 'IA_RESPUESTA_INVALIDA') {
      return res.status(503).json({ error: error.message })
    }
    console.error('Error en sugerencia IA:', error)
    res.status(500).json({ error: 'Error interno al generar la sugerencia.' })
  }
})

router.post('/aplicar', authorize(...ROLES_IA), async (req, res) => {
  const incidenteId = Number(req.body?.incidenteId)
  const titulo = String(req.body?.tituloCaso || '').trim()
  const acciones = Array.isArray(req.body?.acciones) ? req.body.acciones : []

  const errores = []
  if (!Number.isInteger(incidenteId)) errores.push('"incidenteId" es obligatorio.')
  if (!titulo) errores.push('"tituloCaso" es obligatorio.')
  if (acciones.some((a) => !ACCIONES.includes(a?.tipo))) {
    errores.push(`Cada acción debe tener "tipo" en: ${ACCIONES.join(', ')}.`)
  }
  if (errores.length) return res.status(400).json({ mensaje: 'Error de validación.', errores })

  const incidente = await prisma.incidente.findUnique({ where: { id: incidenteId } })
  if (!incidente) return res.status(404).json({ error: `No existe un incidente con id ${incidenteId}.` })

  try {
    const caso = await casoService.crearCaso({
      titulo,
      descripcion: req.body.descripcionCaso || `Caso abierto a partir de la sugerencia IA para el incidente #${incidenteId}.`,
    })
    await casoService.asociarIncidenteAlCaso(caso.id, incidenteId)
    for (const accion of acciones) {
      await casoService.registrarAccion(caso.id, { tipo: accion.tipo, descripcion: accion.descripcion })
    }
    const casoCompleto = await casoService.obtenerCaso(caso.id)
    res.status(201).json({ mensaje: 'Caso creado a partir de la sugerencia IA.', data: casoCompleto })
  } catch (error) {
    if (error.tipo === 'VALIDACION') {
      return res.status(400).json({ mensaje: 'Error de validación.', errores: error.errores })
    }
    console.error('Error al aplicar sugerencia IA:', error)
    res.status(500).json({ error: 'Error al crear el caso sugerido.' })
  }
})

export default router
