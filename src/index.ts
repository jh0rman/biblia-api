import { cors } from "./cors"

export default {
  async fetch(request, env, _ctx): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname

    const headers = {
      ...cors,
      'Cache-Control': 'public, max-age=31536000, immutable',
    }

    // Helper para respuestas JSON rápidas
    const json = (data: any, status = 200) => 
      Response.json(data, { status, headers })

    // Helper para errores
    const error = (msg: string, status = 404) => 
      json({ error: msg }, status)

    // ---------------------------------------------------------
    // ROUTER (Manual Matcher)
    // ---------------------------------------------------------

    // 1. GET /book (Lista de libros)
    if (path === '/book' || path === '/book/') {
      const { results } = await env.DB.prepare(
        'SELECT id, abbreviation, name, nameLong FROM book'
      ).all()
      return json(results)
    }

    // 2. GET /book/:bookId (Un libro específico)
    // Regex captura: /book/GEN
    let match = path.match(/^\/book\/([a-zA-Z0-9]+)\/?$/)
    if (match) {
      const bookId = match[1].toUpperCase()
      const book = await env.DB.prepare(
        'SELECT id, abbreviation, name, nameLong FROM book WHERE id = ?1'
      ).bind(bookId).first()

      if (!book) return error('Book not found')
      return json(book)
    }

    // 3. GET /book/:bookId/chapter (Capítulos de un libro)
    // Regex captura: /book/GEN/chapter
    match = path.match(/^\/book\/([a-zA-Z0-9]+)\/chapter\/?$/)
    if (match) {
      const bookId = match[1].toUpperCase()
      const { results } = await env.DB.prepare(
        'SELECT id, number, reference, bookId FROM chapter WHERE bookId = ?1'
      ).bind(bookId).all()

      if (!results.length) return error('Book not found or no chapters')
      return json(results)
    }

    // 4. GET /book/:bookId/chapter/:chapterId (Un capítulo específico)
    // Regex captura: /book/GEN/chapter/1
    match = path.match(/^\/book\/([a-zA-Z0-9]+)\/chapter\/([a-zA-Z0-9]+)\/?$/)
    if (match) {
      const bookId = match[1].toUpperCase()
      const chapterId = match[2].toLowerCase() // En tu código original era lower
      const id = `${bookId}.${chapterId}`

      const chapter = await env.DB.prepare(
        'SELECT id, number, reference, bookId FROM chapter WHERE id = ?1'
      ).bind(id).first()

      if (!chapter) return error('Chapter not found')
      return json(chapter)
    }

    // 5. GET /book/:bookId/chapter/:chapterId/verse (Versículos de un capítulo)
    // Regex captura: /book/GEN/chapter/1/verse
    match = path.match(/^\/book\/([a-zA-Z0-9]+)\/chapter\/([a-zA-Z0-9]+)\/verse\/?$/)
    if (match) {
      const bookId = match[1].toUpperCase()
      const chapterId = match[2].toLowerCase()
      const id = `${bookId}.${chapterId}`

      const { results } = await env.DB.prepare(
        'SELECT id, number, reference, chapterId FROM verse WHERE chapterId = ?1'
      ).bind(id).all()

      if (!results.length) return error('Chapter not found or no verses')
      return json(results)
    }

    // 6. GET /book/:bookId/chapter/:chapterId/verse/:verseId (Lógica compleja de rangos)
    // Regex captura: /book/GEN/chapter/1/verse/1-3,5
    match = path.match(/^\/book\/([a-zA-Z0-9]+)\/chapter\/([a-zA-Z0-9]+)\/verse\/(.+)$/)
    if (match) {
      const bookId = match[1].toUpperCase()
      const chapterId = match[2].toLowerCase()
      const verseIdRaw = match[3]
      const chapterRefId = `${bookId}.${chapterId}`

      // Validación de formato (igual que tu código original)
      const regexValidator = /^(\d+(?:-\d+)?)(,\d+(?:-\d+)?)*$/
      const isValid = regexValidator.test(verseIdRaw)
      if (!isValid) return error('Invalid verse format', 400)

      // Procesamiento de rangos (1-3 -> 1,2,3)
      const verseStrings = verseIdRaw.split(',')
      const verseLists = verseStrings.map((verseString) => {
        if (verseString.includes('-')) {
          const [start, end] = verseString.split('-').map(Number)
          return [...Array(end - start + 1)].map((_, i) => start + i).map(String)
        }
        return [verseString]
      })
      
      // Aplanamos para tener "1,2,3,5"
      // ADVERTENCIA: En SQL estándar esto se inyecta directamente. 
      // Como validamos con regex arriba que solo son números y guiones, es seguro.
      const verses = verseLists.flat().join(',')

      // D1 no soporta array binding en IN clause fácilmente, así que interpolamos la cadena validada
      const query = `
        SELECT id, number, reference, content, chapterId 
        FROM verse 
        WHERE chapterId = ?1 AND number IN (${verses})
      `
      
      const { results } = await env.DB.prepare(query).bind(chapterRefId).all()

      if (!results.length) return error('Verse not found')
      return json(results)
    }

    // 7. GET /verse/:id (Acceso directo por ID global)
    // Regex captura: /verse/GEN.1.1
    match = path.match(/^\/verse\/(.+)$/)
    if (match) {
      const verseId = match[1].toUpperCase()
      
      const verse = await env.DB.prepare(
        'SELECT id, number, reference, content, chapterId FROM verse WHERE id = ?1'
      ).bind(verseId).first()

      if (!verse) return error('Verse not found')
      return json(verse)
    }

    // 404 por defecto
    return error('Not found')
  },
} satisfies ExportedHandler<Env>
