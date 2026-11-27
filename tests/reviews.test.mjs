import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const source = await readFile(new URL('../src/review-model.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: {target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext} }).outputText
const model = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'))
const initial = JSON.parse(await readFile(new URL('../public/reviews.json', import.meta.url), 'utf8'))

test('original reviews round-trip without losing text or labels', () => {
  const file = model.parseReviewFile(initial)
  assert.equal(file.reviews.length, 7)
  assert.deepEqual(model.parseReviewFile(JSON.parse(JSON.stringify(file))), file)
  assert.equal(file.reviews.find(r => r.name === 'Марина Свердлова').dateLabel, '22 октября 2022')
  assert.equal(model.averageRating(file.reviews), '4,9')
})
test('sorts by actual date and then rating without mutating source', () => {
  const reviews = model.parseReviewFile(initial).reviews
  assert.equal(model.sortReviews(reviews)[0].name, 'Елена')
  assert.equal(model.sortReviews(reviews, 'oldest')[0].name, 'Марина Свердлова')
  assert.equal(model.sortReviews(reviews, 'rating').at(-1).name, 'Ольга')
  assert.deepEqual(reviews.map(r => r.name), initial.reviews.map(r => r.name))
})
test('supports add, edit, delete and an empty list', () => {
  const reviews = model.parseReviewFile(initial).reviews
  const added = {...reviews[0], id:'new-test', name:'Новый автор', date:'2026-11-27', dateLabel:undefined, rating:2, text:'Первая строка\nВторая строка'}
  let file = model.parseReviewFile({schemaVersion:1, reviews:[...reviews, added]})
  assert.equal(model.sortReviews(file.reviews)[0].name, 'Новый автор')
  file = model.parseReviewFile({...file, reviews:file.reviews.map(r => r.id === added.id ? {...r, text:'Исправленный текст'} : r)})
  assert.equal(file.reviews.at(-1).text, 'Исправленный текст')
  assert.deepEqual(model.parseReviewFile({...file, reviews:file.reviews.filter(r => r.id !== added.id)}).reviews, reviews)
  assert.equal(model.averageRating([]), '—')
  assert.deepEqual(model.parseReviewFile({schemaVersion:1,reviews:[]}).reviews, [])
})
test('rejects bad dates, duplicate IDs, invalid ratings and malformed files', () => {
  const review = initial.reviews[0]
  for (const patch of [{date:'2026-02-30'}, {date:'2026-13-01'}, {rating:6}, {rating:0}, {rating:4.5}, {name:'  '}, {id:'../index.html'}, {traits:['x'.repeat(81)]}, {text:'x'.repeat(6001)}]) {
    assert.throws(() => model.parseReviewFile({schemaVersion:1,reviews:[{...review,...patch}]}))
  }
  assert.throws(() => model.parseReviewFile({schemaVersion:1,reviews:[review,review]}))
  for (const value of [null,{},[],{schemaVersion:2,reviews:[]}]) assert.throws(() => model.parseReviewFile(value))
  assert.equal(model.validDate('2024-02-29'), true)
  assert.equal(model.validDate('2026-02-29'), false)
})
test('keeps content as plain text and derives Russian counters', () => {
  const text = '<img src=x onerror=alert(1)> & "quotes"\nстрока'
  assert.equal(model.parseReviewFile({schemaVersion:1,reviews:[{...initial.reviews[0],text}]}).reviews[0].text, text)
  for (const [count,label] of [[0,'0 отзывов'],[1,'1 отзыв'],[2,'2 отзыва'],[7,'7 отзывов'],[11,'11 отзывов'],[21,'21 отзыв'],[24,'24 отзыва']]) assert.equal(model.reviewCount(count),label)
})
test('fetch bypasses cache and rejects HTML or missing files', async () => {
  const oldFetch = globalThis.fetch
  try {
    globalThis.fetch = async (url, options) => {
      assert.match(url,/^\/reviews\.json\?v=\d+$/)
      assert.equal(options.cache,'no-store')
      return new Response(JSON.stringify(initial),{status:200})
    }
    assert.equal((await model.loadReviewFile()).reviews.length,7)
    globalThis.fetch = async () => new Response('<html>SPA fallback</html>',{status:200})
    await assert.rejects(model.loadReviewFile(),/корректного reviews.json/)
    globalThis.fetch = async () => new Response('missing',{status:404})
    await assert.rejects(model.loadReviewFile(),/Не удалось загрузить/)
  } finally { globalThis.fetch = oldFetch }
})
