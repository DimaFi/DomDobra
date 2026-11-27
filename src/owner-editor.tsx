import { useEffect, useRef, useState, type FormEvent, type ChangeEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { averageRating, fingerprint, limits, loadReviewFile, parseReviewFile, reviewCount, reviewDate, sortReviews, validDate, type Review } from './review-model'
import './owner-editor.css'

const DRAFT_KEY = 'positive-reviews-draft-v1'
type Fields = { name: string; relation: string; date: string; rating: number; text: string }
type Draft = { base: string; reviews: Review[] }
const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const emptyFields = (): Fields => ({ name: '', relation: '', date: today(), rating: 5, text: '' })
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Не получилось выполнить действие. Попробуйте ещё раз.'
function readDraft(): Draft | null {
  try {
    const value = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')
    if (typeof value?.base !== 'string') return null
    return { base: value.base, reviews: parseReviewFile({schemaVersion: 1, reviews: value.reviews}).reviews }
  } catch { return null }
}
function downloadReviews(reviews: Review[], filename = 'reviews.json') {
  const blob = new Blob([JSON.stringify({schemaVersion: 1, reviews}, null, 2) + '\n'], {type: 'application/json;charset=utf-8'})
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function ReviewPreview({review}: {review: Review}) {
  return <article className="owner-review">
    <div className="owner-review-heading"><span className="owner-avatar" aria-hidden="true">{review.name.trim().slice(0, 1) || 'И'}</span><div><h3>{review.name || 'Имя автора'}</h3><p>{review.relation || 'Кто оставил отзыв'}</p></div><time dateTime={review.date}>{validDate(review.date) ? reviewDate(review) : 'Дата отзыва'}</time></div>
    <div className="owner-stars" aria-label={`Оценка: ${review.rating} из 5`}>{'★'.repeat(review.rating)}<span>{'★'.repeat(5-review.rating)}</span></div>
    <blockquote>«{review.text || 'Здесь появится текст отзыва. Так он будет выглядеть на сайте.'}»</blockquote>
    {!!review.traits.length && <div className="owner-traits">{review.traits.map(trait => <span key={trait}>{trait}</span>)}</div>}
  </article>
}

function OwnerEditor() {
  const [reviews, setReviews] = useState<Review[]>([])
  const [base, setBase] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [storageWarning, setStorageWarning] = useState('')
  const [pendingDraft, setPendingDraft] = useState<Draft | null>(null)
  const [fields, setFields] = useState<Fields>(emptyFields)
  const [editing, setEditing] = useState<string | null>(null)
  const [deleted, setDeleted] = useState<Review | null>(null)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'form' | 'preview'>('form')
  const [downloaded, setDownloaded] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLElement>(null)
  const dirty = base !== null && fingerprint(reviews) !== base
  const formDirty = fields.name !== '' || fields.relation !== '' || fields.text !== '' || editing !== null

  const openPublished = async (ask = true) => {
    if (ask && (dirty || formDirty) && !window.confirm('Загрузить опубликованный список заново? Нескачанные изменения будут заменены.')) return
    setLoading(true); setError(''); setMessage('')
    try {
      const file = await loadReviewFile()
      const nextBase = fingerprint(file.reviews)
      const draft = readDraft()
      setReviews(file.reviews); setBase(nextBase); setFields(emptyFields()); setEditing(null); setDeleted(null); setDownloaded(false)
      if (!ask && draft && fingerprint(draft.reviews) !== nextBase) {
        setPendingDraft(draft)
      } else {
        setPendingDraft(null)
        try { localStorage.removeItem(DRAFT_KEY) } catch { /* Optional draft cache. */ }
      }
      setMessage('Опубликованные отзывы загружены. Можно добавлять и редактировать.')
    } catch (failure) { setError(errorText(failure)) }
    finally { setLoading(false) }
  }
  useEffect(() => { void openPublished(false) }, [])
  useEffect(() => {
    if (base === null || loading || pendingDraft) return
    try {
      if (dirty) localStorage.setItem(DRAFT_KEY, JSON.stringify({base, reviews}))
      else localStorage.removeItem(DRAFT_KEY)
      setStorageWarning('')
    } catch { setStorageWarning('Браузер не сохраняет черновик. Скачайте файл перед закрытием страницы.') }
  }, [base, reviews, loading, pendingDraft, dirty])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if ((dirty && !downloaded) || formDirty) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, downloaded, formDirty])

  const commit = (next: Review[], info: string) => { setReviews(next); setDownloaded(false); setError(''); setMessage(info) }
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!validDate(fields.date)) { setError('Выберите корректную дату отзыва.'); return }
    const previous = reviews.find(r => r.id === editing)
    const review: Review = {id: previous?.id || 'review-' + crypto.randomUUID(), name: fields.name.trim(), relation: fields.relation.trim(), date: fields.date, rating: fields.rating, text: fields.text.trim(), traits: previous?.traits || [], ...(previous?.date === fields.date && previous.dateLabel ? {dateLabel: previous.dateLabel} : {})}
    try {
      parseReviewFile({schemaVersion: 1, reviews: [review]})
      if (reviews.some(r => r.id !== review.id && r.name === review.name && r.date === review.date && r.text === review.text)) throw new Error('Такой отзыв уже есть в списке.')
      const next = editing ? reviews.map(r => r.id === editing ? review : r) : [...reviews, review]
      parseReviewFile({schemaVersion: 1, reviews: next})
      commit(next, editing ? 'Изменения сохранены в редакторе. Для публикации скачайте и загрузите файл.' : 'Отзыв добавлен в редактор. Можно добавить ещё один или скачать файл.')
      setFields(emptyFields()); setEditing(null); setTab('form'); inputRef.current?.focus()
    } catch (failure) { setError(errorText(failure)) }
  }
  const edit = (review: Review) => {
    if (formDirty && !window.confirm('Перейти к другому отзыву? Несохранённый текст в форме будет заменён.')) return
    setEditing(review.id); setFields({name: review.name, relation: review.relation, date: review.date, rating: review.rating, text: review.text}); setTab('form'); setError('')
    formRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'})
    inputRef.current?.focus({preventScroll: true})
  }
  const remove = (review: Review) => {
    if (!window.confirm(`Убрать отзыв «${review.name}» из списка? До загрузки файла сайт не изменится.`)) return
    commit(reviews.filter(r => r.id !== review.id), 'Отзыв убран из редактора. Удаление можно отменить.'); setDeleted(review)
    if (editing === review.id) { setEditing(null); setFields(emptyFields()) }
  }
  const exportFile = async () => {
    setError('')
    if (base === null || pendingDraft) return
    if (formDirty) { setError('Сначала нажмите «Добавить в список» или «Сохранить изменения» в форме. Так текст попадёт в скачиваемый файл.'); formRef.current?.scrollIntoView({behavior:'smooth'}); return }
    setBusy(true)
    try {
      parseReviewFile({schemaVersion: 1, reviews})
      const latest = await loadReviewFile()
      if (fingerprint(latest.reviews) !== base) {
        if (fingerprint(latest.reviews) === fingerprint(reviews)) { setBase(fingerprint(reviews)); setMessage('Этот список уже опубликован на сайте.'); return }
        throw new Error('Опубликованный файл изменился после открытия редактора. Чтобы не потерять чужие изменения, скачайте резервную копию черновика, затем загрузите опубликованный список заново.')
      }
      downloadReviews(reviews); setDownloaded(true)
      setMessage('Файл reviews.json подготовлен. Загрузите его в /www/domprestarelyh24.ru/ с заменой существующего файла. На сайте пока ничего не изменилось.')
    } catch (failure) { setError(errorText(failure)) }
    finally { setBusy(false) }
  }
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = ''
    if (!file) return
    try {
      if (file.size > limits.bytes) throw new Error('Файл слишком большой. Выберите reviews.json размером до 4 МБ.')
      const imported = parseReviewFile(JSON.parse(await file.text()))
      if ((dirty || formDirty) && !window.confirm('Заменить текущий список отзывами из выбранного файла? Сначала скачайте черновик, если хотите его сохранить.')) return
      // Even an imported file must be compared to the current published version before export.
      const latest = await loadReviewFile()
      setBase(fingerprint(latest.reviews)); setPendingDraft(null); setFields(emptyFields()); setEditing(null); setDeleted(null)
      commit(imported.reviews, 'Файл открыт. Проверьте список: скачиваемый файл заменит все опубликованные отзывы целиком.')
    } catch (failure) { setError(failure instanceof SyntaxError ? 'Файл не читается. Выберите корректный reviews.json.' : errorText(failure)) }
  }
  const selected = reviews.find(r => r.id === editing)
  const preview: Review = { id: 'preview', ...fields, traits: selected?.traits || [], ...(selected?.date === fields.date && selected.dateLabel ? {dateLabel: selected.dateLabel} : {}) }
  const filtered = sortReviews(reviews).filter(r => `${r.name} ${r.relation} ${r.text}`.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')))
  const disabled = loading || base === null || !!pendingDraft || busy
  return <>
    <header className="owner-header"><a href="/" className="owner-brand"><span aria-hidden="true">ПБ</span><div><b>Позитив-Благоденствие</b><small>Редактор отзывов</small></div></a><a href="/reviews/" target="_blank" rel="noreferrer" className="owner-view-link">Посмотреть сайт</a></header>
    <main className="owner-main">
      <section className="owner-intro"><div><p className="owner-eyebrow">Слова, которые важны</p><h1>Отзывы под вашей заботой</h1><p>Добавляйте истории семей, поправляйте текст и сохраняйте готовый файл для сайта.</p></div><div className="owner-intro-mark" aria-hidden="true">❦</div></section>
      <section className="owner-actionbar" aria-label="Файл отзывов"><div><span className={'owner-badge ' + (dirty ? 'is-draft' : '')}>{loading ? 'Загружаем…' : dirty ? 'Есть изменения' : 'Опубликованный список'}</span><strong>{reviewCount(reviews.length)}</strong><span className="owner-average">Средняя оценка {averageRating(reviews)}</span></div><button className="owner-primary" onClick={exportFile} disabled={disabled}>{busy ? 'Проверяем файл…' : 'Скачать файл для сайта'}</button></section>
      <div className="owner-notices" aria-live="polite"><p className="owner-message" hidden={!message} role="status">{message}</p><p className="owner-error" hidden={!error} role="alert">{error}</p><p className="owner-warning" hidden={!storageWarning}>{storageWarning}</p></div>
      {pendingDraft && <section className="owner-warning owner-restore"><div><b>В этом браузере остался черновик</b><p>{pendingDraft.base === base ? 'Можно продолжить с того места, где остановились.' : 'Опубликованный список с тех пор изменился. Старый черновик можно скачать отдельно, чтобы не потерять текст.'}</p></div><div className="owner-row">{pendingDraft.base === base && <button className="owner-secondary" onClick={() => {commit(pendingDraft.reviews, 'Черновик восстановлен. Изменения ещё не опубликованы.'); setPendingDraft(null)}}>Продолжить черновик</button>}<button className="owner-secondary" onClick={() => downloadReviews(pendingDraft.reviews, 'reviews-draft.json')}>Скачать черновик</button><button className="owner-text-button" onClick={() => setPendingDraft(null)}>Начать с опубликованного списка</button></div></section>}
      <div className="owner-workspace">
        <section ref={formRef} className="owner-panel owner-form-panel" aria-labelledby="form-heading"><div className="owner-section-title"><div><p className="owner-eyebrow">{editing ? 'Поправим детали' : 'Новая история'}</p><h2 id="form-heading">{editing ? 'Редактировать отзыв' : 'Добавить отзыв'}</h2></div><span aria-hidden="true" className="owner-flower">✳</span></div>
          <div className="owner-tabs" aria-label="Режим формы"><button aria-pressed={tab === 'form'} onClick={() => setTab('form')}>Заполнить</button><button aria-pressed={tab === 'preview'} onClick={() => setTab('preview')}>Предпросмотр</button></div>
          <form onSubmit={save} hidden={tab !== 'form'}>
            <fieldset disabled={disabled}>
              <label>Имя автора<input ref={inputRef} name="author" required maxLength={limits.name} autoComplete="off" placeholder="Например, Елена" value={fields.name} onChange={e => setFields({...fields, name: e.target.value})}/></label>
              <label>Кто оставил отзыв<input name="relation" maxLength={limits.relation} placeholder="Например, дочь постояльца" value={fields.relation} onChange={e => setFields({...fields, relation: e.target.value})}/></label>
              <div className="owner-form-row"><label>Дата отзыва<input name="date" type="date" min="1900-01-01" max="2200-12-31" required value={fields.date} onChange={e => setFields({...fields, date: e.target.value})}/></label><label>Оценка<select name="rating" value={fields.rating} onChange={e => setFields({...fields, rating: Number(e.target.value)})}>{[5,4,3,2,1].map(n => <option value={n} key={n}>{n} из 5 {'★'.repeat(n)}</option>)}</select></label></div>
              <label>Текст отзыва<textarea name="text" required rows={7} maxLength={limits.text} placeholder="Напишите или вставьте слова автора…" value={fields.text} onChange={e => setFields({...fields, text: e.target.value})}/><small className="owner-counter">{fields.text.length} / {limits.text}</small></label>
              <button type="submit" className="owner-primary owner-full">{editing ? 'Сохранить изменения' : 'Добавить в список'}</button>
            </fieldset>
          </form>
          {tab === 'preview' && <div className="owner-preview"><p className="owner-hint">Так отзыв будет выглядеть на сайте</p><ReviewPreview review={preview}/><button className="owner-secondary owner-full" onClick={() => setTab('form')}>Вернуться к форме</button></div>}
          {formDirty && <button className="owner-text-button owner-cancel" onClick={() => {if(window.confirm('Очистить форму? Несохранённый текст будет потерян.')) {setFields(emptyFields()); setEditing(null)}}}>{editing ? 'Отменить редактирование' : 'Очистить форму'}</button>}
          <p className="owner-hint owner-form-note">Кнопка сохраняет отзыв в список ниже. Чтобы он появился на сайте, скачайте и загрузите файл.</p>
        </section>
        <section className="owner-list" aria-labelledby="list-heading"><div className="owner-list-heading"><div><p className="owner-eyebrow">Всё в одном месте</p><h2 id="list-heading">Ваши отзывы <span>{reviews.length}</span></h2></div></div><label className="owner-search"><span className="owner-sr-only">Поиск по отзывам</span><input type="search" placeholder="Найти по имени или тексту" value={query} onChange={e => setQuery(e.target.value)}/></label>
          {deleted && <div className="owner-undo" role="status"><span>Отзыв «{deleted.name}» убран</span><button onClick={() => {commit([...reviews, deleted], 'Удаление отменено.'); setDeleted(null)}}>Отменить удаление</button></div>}
          {loading ? <div className="owner-empty">Загружаем опубликованные отзывы…</div> : base === null ? <div className="owner-empty"><h3>Не удалось загрузить список</h3><p>Проверьте подключение и нажмите «Загрузить с сайта» ниже.</p></div> : filtered.length ? filtered.map(review => <div className="owner-list-item" key={review.id}><ReviewPreview review={review}/><div className="owner-card-actions"><button className="owner-edit" onClick={() => edit(review)} disabled={disabled}>Редактировать</button><button className="owner-delete" onClick={() => remove(review)} disabled={disabled}>Убрать отзыв</button></div></div>) : <div className="owner-empty"><h3>{query ? 'Ничего не нашли' : 'Начнём с первой истории'}</h3><p>{query ? 'Попробуйте другое имя или слово.' : 'Добавьте отзыв с помощью формы.'}</p></div>}
        </section>
      </div>
      <section className="owner-publish owner-panel" aria-labelledby="publish-heading"><div><p className="owner-eyebrow">Остался один шаг</p><h2 id="publish-heading">Как опубликовать изменения</h2><p>Скачайте <b>reviews.json</b>, откройте файловый менеджер REG.RU и загрузите файл с заменой в папку:</p><code>/www/domprestarelyh24.ru/</code><p>Рядом с <b>index.html</b>. Не в папку <b>reviews</b>. Имя файла должно быть ровно <b>reviews.json</b>, без «(1)» и других дополнений.</p><p className="owner-hint">После загрузки новые посетители увидят изменения при открытии страницы. Уже открытая страница отзывов проверяет обновления каждые 30 секунд и при возвращении на вкладку.</p></div><button className="owner-primary" onClick={exportFile} disabled={disabled}>{busy ? 'Проверяем файл…' : 'Скачать файл для сайта'}</button></section>
      <details className="owner-extra"><summary>Резервная копия и работа с файлом</summary><div><p>Перед изменениями можно скачать копию опубликованных отзывов. Полный список можно открыть из ранее скачанного файла; он заменит список в редакторе.</p><div className="owner-row"><button className="owner-secondary" onClick={() => {if(base) downloadReviews(JSON.parse(base), 'reviews-backup.json')}} disabled={!base || loading}>Скачать опубликованную копию</button><label className="owner-file-button">Открыть файл отзывов<input type="file" accept=".json,application/json" onChange={importFile} disabled={loading || busy}/></label><button className="owner-secondary" onClick={() => void openPublished()} disabled={loading || busy}>Загрузить с сайта</button><button className="owner-secondary" onClick={() => downloadReviews(reviews, 'reviews-draft.json')} disabled={!base}>Скачать резервную копию черновика</button></div></div></details>
      <footer className="owner-footer">Изменения публикуются только после загрузки файла через REG.RU.<br/>Эта страница не имеет доступа к записи файлов сайта.</footer>
    </main>
  </>
}
createRoot(document.getElementById('root')!).render(<OwnerEditor/> )
