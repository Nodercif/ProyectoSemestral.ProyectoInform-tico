// src/services/agenteService.js
// Agente de IA local (Qwen3:8B sobre Ollama) que analiza el relato de un
// incidente y sugiere tipo, gravedad, acciones de intervención y si conviene
// abrir un caso. La sugerencia NUNCA se guarda sola: el funcionario la revisa
// y decide si la aplica.

import prisma from '../config/prisma.js'

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434'
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen3:8b'
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS || 180000)

export const TIPOS = ['CONFLICTO', 'AGRESION_FISICA', 'AGRESION_VERBAL', 'ACOSO', 'DANO_MATERIAL']
export const GRAVEDADES = ['LEVE', 'MODERADO', 'GRAVE', 'MUY_GRAVE']
export const ACCIONES = ['CITACION', 'DERIVACION_ORIENTACION', 'ENTREVISTA', 'DERIVACION_PSICOLOGO']

// Esquema JSON que Ollama obliga a respetar en la respuesta (structured outputs)
const ESQUEMA_RESPUESTA = {
  type: 'object',
  properties: {
    tipo: { type: 'string', enum: TIPOS },
    gravedad: { type: 'string', enum: GRAVEDADES },
    justificacion: { type: 'string' },
    accionesSugeridas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tipo: { type: 'string', enum: ACCIONES },
          descripcion: { type: 'string' },
        },
        required: ['tipo', 'descripcion'],
      },
    },
    requiereCaso: { type: 'boolean' },
    tituloCaso: { type: 'string' },
    alertas: { type: 'array', items: { type: 'string' } },
  },
  required: ['tipo', 'gravedad', 'justificacion', 'accionesSugeridas', 'requiereCaso', 'tituloCaso', 'alertas'],
}

const PROMPT_SISTEMA = `Eres un asistente del Encargado de Convivencia Escolar de un colegio en Chile.
Analizas el relato de un incidente y propones una clasificación. Un funcionario humano revisa tu propuesta antes de guardarla.

Tipos de incidente:
- CONFLICTO: discusión o desacuerdo sin agresión.
- AGRESION_VERBAL: insultos, amenazas, burlas o descalificaciones.
- AGRESION_FISICA: golpes, empujones, patadas o cualquier contacto físico violento.
- ACOSO: hostigamiento reiterado en el tiempo hacia un mismo estudiante (bullying), incluido el ciberacoso.
- DANO_MATERIAL: daño o destrucción de bienes del colegio o de otras personas.

Niveles de gravedad:
- LEVE: altera la convivencia sin daño a personas.
- MODERADO: afecta a otros, pero sin lesiones ni riesgo serio.
- GRAVE: lesiones, amenazas serias, acoso o daño importante.
- MUY_GRAVE: riesgo para la integridad física o psicológica, uso de armas, abuso o delitos.

Acciones de intervención posibles:
- CITACION: citar al apoderado.
- ENTREVISTA: entrevista con los estudiantes involucrados.
- DERIVACION_ORIENTACION: derivar al orientador.
- DERIVACION_PSICOLOGO: derivar a psicólogo.

Reglas:
- Usa solo la información del relato y del historial entregado. No inventes hechos.
- Si un estudiante tiene incidentes previos, considéralo reincidencia y súbelo a "alertas".
- "requiereCaso" es true si la gravedad es GRAVE o MUY_GRAVE, si hay ACOSO o si hay reincidencia.
- Si "requiereCaso" es false, "tituloCaso" debe ser "".
- Si el relato sugiere un posible delito o vulneración de derechos, agrégalo a "alertas" indicando que debe evaluarse la denuncia según la normativa vigente.
- Responde en español, con una justificación breve (máximo 3 oraciones).`

/**
 * Obtiene los incidentes previos de los estudiantes indicados, para que el
 * agente pueda detectar reincidencia.
 */
async function obtenerHistorial(estudianteIds) {
  if (!estudianteIds?.length) return []

  const estudiantes = await prisma.estudiante.findMany({
    where: { id: { in: estudianteIds } },
    include: {
      involucrados: {
        include: { incidente: { select: { fecha: true, tipo: true, gravedad: true } } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      },
    },
  })

  return estudiantes.map((e) => ({
    estudiante: `${e.nombres} ${e.apellidos} (${e.curso})`,
    incidentesPrevios: e.involucrados.map((inv) => ({
      fecha: inv.incidente.fecha.toISOString().slice(0, 10),
      tipo: inv.incidente.tipo,
      gravedad: inv.incidente.gravedad,
      rol: inv.rol,
    })),
  }))
}

function construirMensajeUsuario({ descripcion, involucrados, historial }) {
  let texto = `Relato del incidente:\n"""\n${descripcion.trim()}\n"""\n`

  if (involucrados?.length) {
    texto += '\nInvolucrados declarados:\n'
    for (const inv of involucrados) {
      texto += `- ${inv.nombre || 'Estudiante'}: ${inv.rol}${inv.observacion ? ` (${inv.observacion})` : ''}\n`
    }
  }

  if (historial.length) {
    texto += '\nHistorial de incidentes previos de los involucrados:\n'
    texto += JSON.stringify(historial, null, 2)
  } else {
    texto += '\nNo se entregó historial de los involucrados.'
  }

  return texto
}

/** Normaliza la respuesta del modelo para que solo contenga valores válidos. */
function sanear(sugerencia) {
  const acciones = Array.isArray(sugerencia.accionesSugeridas) ? sugerencia.accionesSugeridas : []
  const requiereCaso = Boolean(sugerencia.requiereCaso)
  return {
    tipo: TIPOS.includes(sugerencia.tipo) ? sugerencia.tipo : null,
    gravedad: GRAVEDADES.includes(sugerencia.gravedad) ? sugerencia.gravedad : null,
    justificacion: String(sugerencia.justificacion || '').trim(),
    accionesSugeridas: acciones
      .filter((a) => ACCIONES.includes(a?.tipo))
      // sin acciones repetidas
      .filter((a, i, arr) => arr.findIndex((b) => b.tipo === a.tipo) === i)
      .map((a) => ({ tipo: a.tipo, descripcion: String(a.descripcion || '').trim() })),
    requiereCaso,
    tituloCaso: requiereCaso ? String(sugerencia.tituloCaso || '').trim() : '',
    alertas: (Array.isArray(sugerencia.alertas) ? sugerencia.alertas : [])
      .map((a) => String(a).trim())
      .filter(Boolean),
  }
}

function errorIA(mensaje, tipo = 'IA_NO_DISPONIBLE') {
  const error = new Error(mensaje)
  error.tipo = tipo
  return error
}

/**
 * Pide a Qwen3 una sugerencia de clasificación para el incidente.
 * @param {{ descripcion: string, involucrados?: {estudianteId:number, rol:string, observacion?:string, nombre?:string}[] }} datos
 */
export async function sugerirClasificacion(datos) {
  const descripcion = String(datos?.descripcion || '')
  if (descripcion.trim().length < 15) {
    const error = new Error('Datos inválidos')
    error.tipo = 'VALIDACION'
    error.errores = ['Describa lo sucedido con al menos 15 caracteres para obtener una sugerencia.']
    throw error
  }

  const involucrados = Array.isArray(datos.involucrados) ? datos.involucrados : []
  const estudianteIds = [...new Set(involucrados.map((i) => Number(i.estudianteId)).filter(Number.isInteger))]
  const historial = await obtenerHistorial(estudianteIds)

  let respuesta
  try {
    respuesta = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        stream: false,
        think: false, // sin "modo razonamiento": mucho más rápido en una GPU de 4 GB
        format: ESQUEMA_RESPUESTA,
        options: { temperature: 0.2, num_ctx: 8192 },
        keep_alive: '10m',
        messages: [
          { role: 'system', content: PROMPT_SISTEMA },
          { role: 'user', content: construirMensajeUsuario({ descripcion, involucrados, historial }) },
        ],
      }),
    })
  } catch (e) {
    if (e.name === 'TimeoutError') {
      throw errorIA('El modelo tardó demasiado en responder. Intente nuevamente.')
    }
    throw errorIA(`No se pudo conectar con Ollama en ${OLLAMA_URL}. ¿Está iniciado?`)
  }

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => '')
    if (respuesta.status === 404) {
      throw errorIA(`El modelo "${OLLAMA_MODEL}" no está descargado. Ejecute: ollama pull ${OLLAMA_MODEL}`)
    }
    throw errorIA(`Ollama respondió ${respuesta.status}: ${detalle.slice(0, 200)}`)
  }

  const cuerpo = await respuesta.json()
  let sugerencia
  try {
    sugerencia = JSON.parse(cuerpo.message?.content ?? '')
  } catch {
    throw errorIA('El modelo devolvió una respuesta que no se pudo interpretar.', 'IA_RESPUESTA_INVALIDA')
  }

  return {
    ...sanear(sugerencia),
    historialConsiderado: historial.filter((h) => h.incidentesPrevios.length > 0),
    modelo: OLLAMA_MODEL,
    duracionMs: cuerpo.total_duration ? Math.round(cuerpo.total_duration / 1e6) : null,
  }
}

/** Verifica que Ollama esté corriendo y el modelo descargado. */
export async function estadoIA() {
  try {
    const r = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(3000) })
    const { models = [] } = await r.json()
    const nombres = models.map((m) => m.name)
    const disponible = nombres.some((n) => n === OLLAMA_MODEL || n === `${OLLAMA_MODEL}:latest`)
    return { ollama: true, modelo: OLLAMA_MODEL, modeloDescargado: disponible, modelosInstalados: nombres }
  } catch {
    return { ollama: false, modelo: OLLAMA_MODEL, modeloDescargado: false, modelosInstalados: [] }
  }
}
