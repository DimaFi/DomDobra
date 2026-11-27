export type Review = {
  id: string
  name: string
  relation: string
  date: string
  dateLabel?: string
  rating: number
  text: string
  traits: string[]
}
export type ReviewFile = { schemaVersion: 1; reviews: Review[] }
export const limits = { name: 100, relation: 160, text: 6000, reviews: 2000, bytes: 4_000_000 }

export function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  const parsed = new Date(value + 'T12:00:00Z')
  return year >= 1900 && year <= 2200 && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function parseReviewFile(value: unknown): ReviewFile {
  if (!value || typeof value !== 'object') throw new Error('Это не файл отзывов. Выберите reviews.json, скачанный из редактора.')
  const file = value as Record<string, unknown>
  if (file.schemaVersion !== 1 || !Array.isArray(file.reviews) || file.reviews.length > limits.reviews) throw new Error('Неподдерживаемый формат файла отзывов.')
  const ids = new Set<string>()
  const reviews = file.reviews.map((item: unknown, index: number): Review => {
    const bad = () => new Error('Проверьте данные отзыва № ' + (index + 1) + ': имя, дату, оценку и текст.')
    if (!item || typeof item !== 'object') throw bad()
    const r = item as Record<string, unknown>
    const text = (key: string, max: number, required = false) => {
      const s = r[key]
      if (typeof s !== 'string' || s.length > max || (required && !s.trim())) throw bad()
      return s.trim()
    }
    const id = text('id', 120, true)
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || ids.has(id) || !validDate(r.date) || !Number.isInteger(r.rating) || Number(r.rating) < 1 || Number(r.rating) > 5) throw bad()
    ids.add(id)
    const traits = r.traits === undefined ? [] : r.traits
    if (!Array.isArray(traits) || traits.length > 10 || traits.some(t => typeof t !== 'string' || t.length > 80)) throw bad()
    const dateLabel = r.dateLabel === undefined ? undefined : text('dateLabel', 80)
    return {id, name: text('name', limits.name, true), relation: text('relation', limits.relation), date: r.date, ...(dateLabel ? {dateLabel} : {}), rating: Number(r.rating), text: text('text', limits.text, true), traits: traits as string[]}
  })
  return {schemaVersion: 1, reviews}
}

export async function loadReviewFile(signal?: AbortSignal): Promise<ReviewFile> {
  const response = await fetch('/reviews.json?v=' + Date.now(), { cache: 'no-store', signal })
  if (!response.ok) throw new Error('Не удалось загрузить отзывы с сайта. Попробуйте ещё раз или откройте сохранённый reviews.json.')
  const raw = await response.text()
  if (raw.length > limits.bytes) throw new Error('Файл отзывов слишком большой.')
  try { return parseReviewFile(JSON.parse(raw)) }
  catch (error) {
    if (error instanceof SyntaxError) throw new Error('На сайте пока нет корректного reviews.json. Сначала загрузите обновление сайта или откройте сохранённый файл.')
    throw error
  }
}

export function fingerprint(reviews: Review[]): string { return JSON.stringify(reviews) }
export function reviewDate(review: Review): string {
  return review.dateLabel || new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(review.date + 'T12:00:00'))
}
export function sortReviews(reviews: Review[], sort = 'newest'): Review[] {
  return [...reviews].sort((a, b) => (sort === 'rating' ? b.rating - a.rating : 0) || (sort === 'oldest' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)) || a.id.localeCompare(b.id))
}
export function reviewCount(count: number): string {
  const ending = count % 100 >= 11 && count % 100 <= 14 ? 'отзывов' : count % 10 === 1 ? 'отзыв' : count % 10 >= 2 && count % 10 <= 4 ? 'отзыва' : 'отзывов'
  return count + ' ' + ending
}
export function averageRating(reviews: Review[]): string {
  return reviews.length ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toLocaleString('ru-RU', {minimumFractionDigits: 1, maximumFractionDigits: 1}) : '—'
}
