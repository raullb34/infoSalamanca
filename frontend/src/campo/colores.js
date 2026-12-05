// Colores de «Mi campo» por lo que lleva cada tierra (mapa, leyenda y fichas)
export const COLORES = { cereal: '#f9a825', leguminosa: '#43a047', mejorante: '#26c6da', barbecho: '#a1887f', otro: '#ab47bc', nada: '#eceff1' }

// Cultivo del catálogo → color
export function colorDe(c) {
  if (!c) return COLORES.nada
  if (c.tipo !== 'cultivo') return COLORES.barbecho
  if (c.leguminosa) return COLORES.leguminosa
  if (c.mejorante) return COLORES.mejorante
  if (c.familia === 'Poaceae') return COLORES.cereal
  return COLORES.otro
}
