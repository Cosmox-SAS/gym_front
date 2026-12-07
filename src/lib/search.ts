/**
 * Utilidades de búsqueda de texto.
 *
 * `normalizeSearch` deja el texto comparable ignorando mayúsculas y tildes
 * ("José Muñoz" → "jose munoz"), igual que hace MySQL con utf8mb4_unicode_ci
 * en las búsquedas del backend.
 */
export const normalizeSearch = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** Deja solo los dígitos, para comparar teléfonos o cédulas sin espacios ni guiones. */
export const digitsOnly = (value: unknown): string => String(value ?? '').replace(/\D/g, '')

/** true si `text` contiene `term`, ignorando mayúsculas y tildes. */
export const matchesSearch = (text: unknown, term: string): boolean =>
  normalizeSearch(text).includes(normalizeSearch(term))
