import 'dotenv/config'
import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { cert, getApps, initializeApp, applicationDefault } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

declare global {
  namespace Express {
    interface Request {
      studentId?: string
    }
  }
}

const app = express()
const port = Number(process.env.PORT ?? 4000)
const allowedOrigins = (process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173').split(',').map((origin) => origin.trim())
app.disable('x-powered-by')
app.use(cors({ origin: allowedOrigins, credentials: false }))
app.use(express.json({ limit: '1mb' }))
app.use('/api', rateLimit({ windowMs: 60_000, limit: 50, standardHeaders: 'draft-8', legacyHeaders: false }))

let firebaseReady = false
if (getApps().length > 0) firebaseReady = true
else if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
  const serviceAccount: unknown = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
  initializeApp({ credential: cert(serviceAccount as Parameters<typeof cert>[0]) })
  firebaseReady = true
} else if (process.env.GOOGLE_APPLICATION_CREDENTIALS && process.env.FIREBASE_PROJECT_ID) {
  initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID })
  firebaseReady = true
} else if (process.env.FIREBASE_PROJECT_ID) {
  initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID })
  firebaseReady = true
}

function db() {
  if (!firebaseReady) throw new HttpError(503, 'Firebase Admin is not configured. Add service credentials to backend/.env.')
  return getFirestore()
}

class HttpError extends Error {
  constructor(public readonly status: number, message: string) { super(message) }
}

function requireStudent(req: Request, res: Response, next: NextFunction) {
  void (async () => {
    const header = req.header('authorization')
    if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'Sign in to use this feature.')
    const token = header.slice(7)
    if (process.env.ENABLE_DEMO_AUTH === 'true' && token === 'dev-token') {
      req.studentId = 'local-demo-student'
      next()
      return
    }
    if (!firebaseReady) throw new HttpError(503, 'Firebase Authentication is not configured on the backend.')
    try {
      const decoded = await getAuth().verifyIdToken(token)
      req.studentId = decoded.uid
      next()
    } catch {
      throw new HttpError(401, 'Your sign-in has expired. Please sign in again.')
    }
  })().catch(next)
}

function studentId(req: Request): string {
  if (!req.studentId) throw new HttpError(401, 'Sign in to use this feature.')
  return req.studentId
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) throw new HttpError(400, result.error.issues.map((issue) => issue.message).join('; '))
  return result.data
}

const chatSchema = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(6000) })).min(1).max(24),
  language: z.enum(['English', 'Telugu', 'Telugu-English', 'Hindi']).default('English'),
})
const explainSchema = z.object({
  text: z.string().trim().min(30).max(30_000),
  action: z.enum(['explain', 'summary', 'questions', 'notes']),
  language: z.enum(['simple', 'Telugu', 'Telugu-English', 'Hindi']).default('simple'),
})
const quizSchema = z.object({
  text: z.string().trim().min(30).max(20_000),
  count: z.number().int().min(1).max(10).default(5),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
})
const taskSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(160),
  subject: z.string().trim().min(1).max(80),
  done: z.boolean(),
})
const tasksSchema = z.object({ tasks: z.array(taskSchema).max(100) })
const resultSchema = z.object({
  subject: z.string().trim().min(1).max(80),
  score: z.number().int().min(0).max(100),
  total: z.number().int().min(1).max(200),
  completedAt: z.string().datetime().optional(),
})
const videoSchema = z.object({
  query: z.string().trim().min(2).max(120),
  language: z.enum(['English', 'Telugu']).default('English'),
})

type AiMessage = { role: 'system' | 'user' | 'assistant'; content: string }

async function askModel(messages: AiMessage[]): Promise<string> {
  const provider = process.env.AI_PROVIDER ?? 'ollama'
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 90_000)
  try {
    let response: globalThis.Response
    if (provider === 'ollama') {
      const base = (process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434').replace(/\/$/, '')
      response = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: process.env.OLLAMA_MODEL ?? 'qwen2.5:7b', messages, stream: false }),
        signal: controller.signal,
      })
    } else if (provider === 'openai') {
      if (!process.env.AI_API_KEY) throw new HttpError(503, 'AI_API_KEY is required for the hosted AI provider.')
      const base = (process.env.AI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '')
      response = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.AI_API_KEY}` },
        body: JSON.stringify({ model: process.env.AI_MODEL ?? 'gpt-4o-mini', messages, temperature: 0.4 }),
        signal: controller.signal,
      })
    } else if (provider === 'gemini') {
      if (!process.env.AI_API_KEY) throw new HttpError(503, 'AI_API_KEY is required for Gemini.')
      const model = process.env.AI_MODEL ?? 'gemini-2.0-flash'
      const endpoint = new URL(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`)
      endpoint.searchParams.set('key', process.env.AI_API_KEY)
      const system = messages.find((message) => message.role === 'system')?.content
      const contents = messages.filter((message) => message.role !== 'system').map((message) => ({
        role: message.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: message.content }],
      }))
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents,
          generationConfig: { temperature: 0.4 },
        }),
        signal: controller.signal,
      })
    } else {
      throw new HttpError(503, 'AI_PROVIDER must be set to "ollama", "openai", or "gemini".')
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new HttpError(502, 'The AI provider rejected its credentials. Check the backend configuration.')
      if (response.status === 404 && provider === 'ollama') throw new HttpError(503, `Ollama model "${process.env.OLLAMA_MODEL ?? 'qwen2.5:7b'}" is unavailable. Start Ollama and pull the model first.`)
      throw new HttpError(502, `The AI provider returned an error (${response.status}).`)
    }
    const data: unknown = await response.json()
    const answer = provider === 'ollama'
      ? (data as { message?: { content?: string } }).message?.content
      : provider === 'gemini'
        ? (data as { candidates?: { content?: { parts?: { text?: string }[] } }[] }).candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('')
        : (data as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content
    if (typeof answer !== 'string' || !answer.trim()) throw new HttpError(502, 'The AI provider returned an empty response.')
    return answer.trim()
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (error instanceof Error && error.name === 'AbortError') throw new HttpError(504, 'The AI provider took too long to respond. Please try again.')
    if (error instanceof TypeError) throw new HttpError(503, `Could not connect to the ${provider} AI service. Check that it is running and configured.`)
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

const studentSystem = 'You are a supportive educational tutor for students. Be age-appropriate, patient, accurate, and concise. Explain reasoning step by step when useful. When asked for Telugu-English, understand transliterated Telugu and reply in natural, simple Telugu written in Latin letters mixed with English. Never request sensitive personal information. If unsure, clearly say so and suggest checking class materials or asking a teacher. Do not claim to have read material that was not provided.'

app.get('/api/health', (_req, res) => res.json({ status: 'ok', aiProvider: process.env.AI_PROVIDER ?? 'ollama', firebaseConfigured: firebaseReady }))

app.post('/api/ai/chat', requireStudent, async (req, res) => {
  const input = parse(chatSchema, req.body)
  const history: AiMessage[] = input.messages.map((message) => ({ role: message.role, content: message.content }))
  const answer = await askModel([{ role: 'system', content: `${studentSystem} Respond in ${input.language}.` }, ...history])
  res.json({ answer })
})

app.post('/api/ai/explain', requireStudent, async (req, res) => {
  const input = parse(explainSchema, req.body)
  const instructions = {
    explain: 'Explain the key ideas in plain language. Preserve important details and cite any [Page N] markers from the source.',
    summary: 'Write a concise, accurate summary of the key ideas. Preserve any relevant [Page N] references.',
    questions: 'Create 5 useful exam-style questions and provide brief answer keys. Use only facts in the provided text and include [Page N] references where available.',
    notes: 'Create clear revision notes with key terms, definitions, and concise bullet points. Include [Page N] references where available.',
  }[input.action]
  const language = input.language === 'simple' ? 'plain, accessible English' : input.language
  const explanation = await askModel([
    { role: 'system', content: `${studentSystem} Respond in ${language}. Do not make up page references.` },
    { role: 'user', content: `${instructions}\n\nDocument text:\n${input.text}` },
  ])
  res.json({ explanation })
})

app.post('/api/ai/quiz', requireStudent, async (req, res) => {
  const input = parse(quizSchema, req.body)
  const raw = await askModel([
    { role: 'system', content: `${studentSystem} Return only valid JSON with this shape: {"questions":[{"question":"...","choices":["...","...","...","..."],"answer":0,"explanation":"..."}]}. answer is a zero-based integer. Questions must be based only on the source text.` },
    { role: 'user', content: `Generate ${input.count} ${input.difficulty} multiple-choice questions from this text:\n${input.text}` },
  ])
  try {
    const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    const output = z.object({ questions: z.array(z.object({ question: z.string(), choices: z.array(z.string()).length(4), answer: z.number().int().min(0).max(3), explanation: z.string() })).min(1).max(10) }).parse(JSON.parse(jsonText))
    res.json(output)
  } catch {
    throw new HttpError(502, 'The AI response was not a valid quiz. Please try generating it again.')
  }
})

app.get('/api/profile', requireStudent, async (req, res) => {
  const ref = db().collection('users').doc(studentId(req))
  const snapshot = await ref.get()
  res.json({ profile: snapshot.exists ? snapshot.data() : null })
})

app.put('/api/profile', requireStudent, async (req, res) => {
  const input = parse(z.object({
    displayName: z.string().trim().min(1).max(80).optional(),
    preferences: z.object({ language: z.enum(['English', 'Telugu', 'Telugu-English']).optional(), theme: z.enum(['light', 'dark']).optional() }).optional(),
  }), req.body)
  const ref = db().collection('users').doc(studentId(req))
  await ref.set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
  res.json({ ok: true })
})

app.get('/api/plans', requireStudent, async (req, res) => {
  const snapshot = await db().collection('users').doc(studentId(req)).collection('plans').doc('current').get()
  res.json({ tasks: snapshot.exists ? snapshot.data()?.tasks ?? [] : [] })
})

app.put('/api/plans', requireStudent, async (req, res) => {
  const input = parse(tasksSchema, req.body)
  await db().collection('users').doc(studentId(req)).collection('plans').doc('current').set({
    tasks: input.tasks,
    updatedAt: FieldValue.serverTimestamp(),
  })
  res.json({ ok: true })
})

app.get('/api/results', requireStudent, async (req, res) => {
  const snapshot = await db().collection('users').doc(studentId(req)).collection('quizResults').orderBy('createdAt', 'desc').limit(50).get()
  res.json({ results: snapshot.docs.map((document) => ({ id: document.id, ...document.data() })) })
})

app.post('/api/results', requireStudent, async (req, res) => {
  const input = parse(resultSchema, req.body)
  const document = await db().collection('users').doc(studentId(req)).collection('quizResults').add({
    ...input,
    createdAt: FieldValue.serverTimestamp(),
  })
  res.status(201).json({ id: document.id })
})

app.get('/api/chat/history', requireStudent, async (req, res) => {
  const snapshot = await db().collection('users').doc(studentId(req)).collection('chatHistory').orderBy('createdAt', 'desc').limit(30).get()
  res.json({ conversations: snapshot.docs.map((document) => ({ id: document.id, ...document.data() })) })
})

app.post('/api/chat/history', requireStudent, async (req, res) => {
  const input = parse(z.object({
    title: z.string().trim().min(1).max(120),
    messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(6000) })).max(50),
  }), req.body)
  const document = await db().collection('users').doc(studentId(req)).collection('chatHistory').add({
    ...input,
    createdAt: FieldValue.serverTimestamp(),
  })
  res.status(201).json({ id: document.id })
})

app.post('/api/videos/search', requireStudent, async (req, res) => {
  const input = parse(videoSchema, req.body)
  const key = process.env.YOUTUBE_API_KEY
  if (!key) throw new HttpError(503, 'YouTube video search is not configured. Add YOUTUBE_API_KEY to backend/.env.')
  const q = `${input.query} ${input.language === 'Telugu' ? 'Telugu' : 'educational'}`
  const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search')
  searchUrl.search = new URLSearchParams({ part: 'snippet', type: 'video', maxResults: '9', safeSearch: 'strict', q, key }).toString()
  const searchResponse = await fetch(searchUrl)
  if (!searchResponse.ok) throw new HttpError(502, 'YouTube search failed. Check the API key and YouTube Data API settings.')
  const searchData = await searchResponse.json() as {
    items?: {
      id?: { videoId?: string }
      snippet?: { title?: string; channelTitle?: string; thumbnails?: { medium?: { url?: string } } }
    }[]
  }
  const items = (searchData.items ?? []).flatMap((item) => item.id?.videoId && item.snippet ? [{
    id: item.id.videoId,
    title: item.snippet.title ?? 'Untitled lesson',
    channel: item.snippet.channelTitle ?? 'YouTube',
    thumbnail: item.snippet.thumbnails?.medium?.url ?? `https://i.ytimg.com/vi/${item.id.videoId}/mqdefault.jpg`,
  }] : [])
  if (items.length === 0) { res.json({ videos: [] }); return }
  const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos')
  detailsUrl.search = new URLSearchParams({ part: 'contentDetails', id: items.map((item) => item.id).join(','), key }).toString()
  const detailsResponse = await fetch(detailsUrl)
  if (!detailsResponse.ok) throw new HttpError(502, 'YouTube video details are unavailable.')
  const details = await detailsResponse.json() as { items?: { id: string; contentDetails?: { duration?: string } }[] }
  const durations = new Map((details.items ?? []).map((item) => [item.id, item.contentDetails?.duration]))
  res.json({ videos: items.map((item) => ({ ...item, duration: formatDuration(durations.get(item.id)) })) })
})

function formatDuration(value?: string): string | undefined {
  if (!value) return undefined
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
  if (!match) return undefined
  const hours = Number(match[1] ?? 0)
  const minutes = Number(match[2] ?? 0)
  const seconds = Number(match[3] ?? 0)
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${minutes}:${String(seconds).padStart(2, '0')}`
}

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message })
    return
  }
  console.error('Unhandled API error:', error)
  res.status(500).json({ error: 'An unexpected server error occurred.' })
})

app.listen(port, '0.0.0.0', () => {
  console.log(`Study AI API listening on http://localhost:${port}`)
  if (!firebaseReady) console.warn('Firebase Admin is not configured; protected API routes return 503.')
})
