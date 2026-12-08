// Panel que muestra la sugerencia del agente IA (Qwen3 local vía Ollama).
// La sugerencia es solo una propuesta: el funcionario decide si la aplica.

const labelTipo = { CONFLICTO: 'Conflicto', AGRESION_FISICA: 'Agresión Física', AGRESION_VERBAL: 'Agresión Verbal', ACOSO: 'Acoso', DANO_MATERIAL: 'Daño Material' };
const labelGravedad = { LEVE: 'Leve', MODERADO: 'Moderado', GRAVE: 'Grave', MUY_GRAVE: 'Muy Grave' };
export const labelAccion = {
  CITACION: 'Citación de apoderado',
  ENTREVISTA: 'Entrevista',
  DERIVACION_ORIENTACION: 'Derivación a orientación',
  DERIVACION_PSICOLOGO: 'Derivación a psicólogo',
};

const colorGravedad = {
  LEVE: 'var(--success)', MODERADO: 'var(--warning)', GRAVE: 'var(--danger)', MUY_GRAVE: 'var(--danger)',
};

export default function SugerenciaIA({ sugerencia, onAplicar, onCerrar, aplicada }) {
  if (!sugerencia) return null;
  const s = sugerencia;

  return (
    <div className="card" style={{ borderColor: 'var(--accent)', background: 'var(--accent-light)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
        <h3 style={{ fontSize: 15, fontWeight: 600 }}>✨ Sugerencia IA</h3>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>
          {s.modelo}{s.duracionMs ? ` · ${(s.duracionMs / 1000).toFixed(1)} s` : ''}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <Chip>{labelTipo[s.tipo] || 'Tipo no determinado'}</Chip>
        <Chip color={colorGravedad[s.gravedad]}>{labelGravedad[s.gravedad] || 'Gravedad no determinada'}</Chip>
        {s.requiereCaso && <Chip color="var(--accent)">Requiere abrir caso</Chip>}
      </div>

      {s.justificacion && <p style={{ fontSize: 13, marginBottom: 10 }}>{s.justificacion}</p>}

      {s.alertas?.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          {s.alertas.map((a, i) => (
            <p key={i} style={{ fontSize: 13, color: 'var(--danger)' }}>⚠ {a}</p>
          ))}
        </div>
      )}

      {s.accionesSugeridas?.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>Acciones de intervención sugeridas</p>
          <ul style={{ paddingLeft: 18, fontSize: 13 }}>
            {s.accionesSugeridas.map((a, i) => (
              <li key={i}><strong>{labelAccion[a.tipo]}</strong>{a.descripcion ? ` — ${a.descripcion}` : ''}</li>
            ))}
          </ul>
        </div>
      )}

      {s.requiereCaso && s.tituloCaso && (
        <p style={{ fontSize: 13, marginBottom: 10 }}>
          <span style={{ color: 'var(--muted)' }}>Título de caso propuesto:</span> {s.tituloCaso}
        </p>
      )}

      <p style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 12 }}>
        Propuesta generada por IA local. Revísela antes de guardar: la decisión final es del funcionario.
      </p>

      <div style={{ display: 'flex', gap: 8 }}>
        {onAplicar && (
          <button type="button" className="btn-primary" onClick={onAplicar} disabled={aplicada}>
            {aplicada ? '✓ Aplicada' : 'Aplicar tipo y gravedad'}
          </button>
        )}
        {onCerrar && (
          <button type="button" className="btn-secondary" onClick={onCerrar}>Descartar</button>
        )}
      </div>
    </div>
  );
}

function Chip({ children, color = 'var(--text)' }) {
  return (
    <span style={{
      fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 999,
      border: `1.5px solid ${color}`, color, background: 'var(--surface)',
    }}>
      {children}
    </span>
  );
}
