import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowDown, ArrowRight, ArrowUpRight, Bell, BookOpen, BrainCircuit, Copy,
  Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3,
  CloudUpload, Compass, FileText, Flame, GraduationCap, Headphones, Home, LogOut,
  Menu, MessageCircle, Mic, MicOff, Moon, MoreHorizontal, Play, Plus, Search, Send,
  Sparkles, Sun, Target, Trophy, Upload, Volume2, X, Zap,
} from 'lucide-react'
import { onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, setPersistence, browserLocalPersistence, browserSessionPersistence, signOut, updateProfile, type User } from 'firebase/auth'
import { auth, googleProvider } from './lib/firebase'
import { apiRequest } from './lib/api'
import { StudyLogo } from './components/StudyLogo'
import { FocusCameraMonitor } from './components/FocusCameraMonitor'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import './App.css'

type IconType = typeof Home
type ChatMessage = { role: 'user' | 'assistant'; content: string }
type StudyTask = { id: string; title: string; subject: string; done: boolean }
type QuizQuestion = { question: string; choices: string[]; answer: number; explanation: string }
type SpeechResultEvent = Event & { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string; isFinal: boolean }>> }
type SpeechRecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: ((event: Event & { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type SpeechWindow = Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }
const copyrightYear = new Date().getFullYear()

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const initialLocalDay = localDateKey(new Date())

function previousLocalDateKey(key: string) {
  let [year, month, day] = key.split('-').map(Number)
  if (day > 1) return `${year}-${String(month).padStart(2, '0')}-${String(day - 1).padStart(2, '0')}`
  if (month === 1) { year -= 1; month = 12 } else month -= 1
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = month === 2 ? (leapYear ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31
  return `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`
}

const navItems: { to: string; label: string; icon: IconType }[] = [
  { to: '/dashboard', label: 'Overview', icon: Home },
  { to: '/pdf', label: 'PDF tutor', icon: FileText },
  { to: '/quiz', label: 'Quiz arena', icon: Trophy },
  { to: '/chat', label: 'AI study buddy', icon: MessageCircle },
  { to: '/planner', label: 'Study planner', icon: Target },
  { to: '/videos', label: 'Video library', icon: Play },
]

function StartupScreen() {
  const [online, setOnline] = useState(() => navigator.onLine)
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])
  const checkConnection = async () => {
    setChecking(true)
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 5000)
    try {
      await fetch('https://www.gstatic.com/generate_204', { mode: 'no-cors', cache: 'no-store', signal: controller.signal })
      setOnline(true)
    } catch {
      setOnline(false)
    } finally {
      window.clearTimeout(timeout)
      setChecking(false)
    }
  }
  return <motion.main className={`startup-screen ${online ? '' : 'startup-offline'}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <div className="startup-particles" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--particle': i } as React.CSSProperties} />)}</div>
    <div className="startup-content"><StudyLogo className="startup-logo" /><div className="startup-ring"><span /></div><h1>Study<span>AI</span></h1><p>{online ? 'Preparing your learning experience…' : 'You appear to be offline. Reconnect and try again.'}</p>{online && <div className="startup-track" aria-hidden="true"><i /></div>}<small role="status" aria-live="polite">{checking ? 'Checking your internet connection' : online ? 'Checking your secure study space' : 'No internet connection detected'}</small>{(!online || checking) && <button className="startup-retry" type="button" onClick={() => void checkConnection()} disabled={checking}>{checking ? 'Checking…' : 'Retry connection'}</button>}</div>
  </motion.main>
}

function NetworkStatus() {
  const [online, setOnline] = useState(() => navigator.onLine)
  const [reconnected, setReconnected] = useState(false)
  useEffect(() => {
    let restoredTimer = 0
    const handleOnline = () => {
      setOnline(true)
      setReconnected(true)
      window.clearTimeout(restoredTimer)
      restoredTimer = window.setTimeout(() => setReconnected(false), 2600)
    }
    const handleOffline = () => {
      setOnline(false)
      setReconnected(false)
      window.clearTimeout(restoredTimer)
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.clearTimeout(restoredTimer)
    }
  }, [])
  if (online && !reconnected) return null
  if (online) return <motion.aside className="network-banner network-restored" role="status" initial={{ opacity: 0, y: -15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}><CheckCircle2 size={16} /><span><b>Connection restored.</b> You can retry any interrupted request.</span></motion.aside>
  return <motion.aside className="network-banner" role="status" initial={{ opacity: 0, y: -15 }} animate={{ opacity: 1, y: 0 }}><span className="network-dot" /><span><b>You're offline.</b> Your saved planner is still available; AI and sync need a connection.</span><button onClick={() => setOnline(navigator.onLine)}>Retry connection</button></motion.aside>
}

function useStudyState() {
  const [tasks, setTasks] = useState<StudyTask[]>(() => {
    try { return JSON.parse(localStorage.getItem('study-ai-tasks') ?? '[]') as StudyTask[] } catch { return [] }
  })
  const [quizCount, setQuizCount] = useState(() => Number(localStorage.getItem('study-ai-quizzes') ?? 0))
  const [focusMinutes, setFocusMinutes] = useState(() => Number(localStorage.getItem('study-ai-focus-minutes') ?? 0))
  const [xp, setXp] = useState(() => Number(localStorage.getItem('study-ai-xp') ?? 0))
  const [activityDays, setActivityDays] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem('study-ai-activity-days') ?? '[]')
      return Array.isArray(saved) && saved.every((value) => typeof value === 'string') ? saved : []
    } catch { return [] }
  })
  useEffect(() => { localStorage.setItem('study-ai-tasks', JSON.stringify(tasks)) }, [tasks])
  useEffect(() => { localStorage.setItem('study-ai-quizzes', String(quizCount)) }, [quizCount])
  useEffect(() => { localStorage.setItem('study-ai-focus-minutes', String(focusMinutes)) }, [focusMinutes])
  useEffect(() => { localStorage.setItem('study-ai-xp', String(xp)) }, [xp])
  useEffect(() => { localStorage.setItem('study-ai-activity-days', JSON.stringify(activityDays)) }, [activityDays])
  const recordStudyDay = useCallback(() => {
    const today = localDateKey(new Date())
    setActivityDays((days) => days.includes(today) ? days : [...days.slice(-364), today])
  }, [])
  const addFocusMinutes = useCallback((minutes: number) => {
    setFocusMinutes((total) => total + minutes)
    setXp((current) => current + minutes)
    recordStudyDay()
  }, [recordStudyDay])
  const completeQuiz = useCallback(() => {
    setQuizCount((count) => count + 1)
    setXp((current) => current + 25)
    recordStudyDay()
  }, [recordStudyDay])
  const activitySet = new Set(activityDays)
  let cursor = initialLocalDay
  if (!activitySet.has(cursor)) cursor = previousLocalDateKey(cursor)
  let streakDays = 0
  while (activitySet.has(cursor)) {
    streakDays += 1
    cursor = previousLocalDateKey(cursor)
  }
  return { tasks, setTasks, quizCount, completeQuiz, focusMinutes, addFocusMinutes, xp, streakDays, recordStudyDay }
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(!auth)
  const [dark, setDark] = useState(() => localStorage.getItem('study-ai-theme') === 'dark')
  const [authOpen, setAuthOpen] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [welcomeName, setWelcomeName] = useState('')
  const navigate = useNavigate()
  const study = useStudyState()
  useEffect(() => {
    if (!auth) return
    const fallback = window.setTimeout(() => setAuthReady(true), 10_000)
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser)
      setAuthReady(true)
      window.clearTimeout(fallback)
    })
    return () => { window.clearTimeout(fallback); unsubscribe() }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('study-ai-theme', dark ? 'dark' : 'light')
  }, [dark])
  const logout = async () => { if (auth) await signOut(auth); setUser(null); navigate('/') }
  const name = user?.displayName || user?.email?.split('@')[0] || 'Learner'
  const completeSignIn = (signedInUser: User) => {
    setUser(signedInUser)
    setAuthOpen(false)
    navigate('/dashboard')
    setWelcomeName(signedInUser.displayName || signedInUser.email?.split('@')[0] || 'Learner')
    window.setTimeout(() => setWelcomeName(''), 2600)
  }

  if (!authReady) return <StartupScreen />

  return (
    <>
      <NetworkStatus />
      <header className="topbar">
        <Link to="/" className="brand" aria-label="Study AI home"><StudyLogo className="brand-mark" /><span>study<span className="brand-ai">ai</span></span></Link>
        <nav className="top-nav"><a href="#features">Features</a><a href="#how">How it works</a><a href="#faq">FAQ</a></nav>
        <div className="top-actions">
          <button className="icon-btn theme-toggle" aria-label="Toggle color theme" onClick={() => setDark(!dark)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          <button className="button button-quiet top-login" onClick={() => user ? navigate('/dashboard') : setAuthOpen(true)}>{user ? 'Dashboard' : 'Log in'}</button>
          <button className="button button-primary top-cta" onClick={() => user ? navigate('/dashboard') : setAuthOpen(true)}>Get started <ArrowRight size={16} /></button>
          <button className="icon-btn mobile-menu-button" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle menu">{mobileMenu ? <X size={20} /> : <Menu size={20} />}</button>
        </div>
      </header>
      {mobileMenu && <div className="mobile-menu"><a href="#features" onClick={() => setMobileMenu(false)}>Features</a><a href="#how" onClick={() => setMobileMenu(false)}>How it works</a><button onClick={() => { setMobileMenu(false); setAuthOpen(true) }}>Get started</button></div>}
      <Routes>
        <Route path="/" element={<Landing onStart={() => user ? navigate('/dashboard') : setAuthOpen(true)} />} />
        <Route path="/dashboard" element={<Workspace title="Your learning space" active="/dashboard" user={user} name={name} onLogout={logout} onAuthenticate={() => setAuthOpen(true)}><Dashboard name={name} study={study} /></Workspace>} />
        <Route path="/pdf" element={<Workspace title="Your PDF tutor" active="/pdf" user={user} name={name} onLogout={logout} onAuthenticate={() => setAuthOpen(true)}><PdfTutor /></Workspace>} />
        <Route path="/quiz" element={<Workspace title="Quiz arena" active="/quiz" user={user} name={name} onLogout={logout} onAuthenticate={() => setAuthOpen(true)}><QuizArena onComplete={study.completeQuiz} /></Workspace>} />
        <Route path="/chat" element={<Workspace title="AI study buddy" active="/chat" user={user} name={name} onLogout={logout} onAuthenticate={() => setAuthOpen(true)}><StudyChat user={user} /></Workspace>} />
        <Route path="/planner" element={<Workspace title="Study planner" active="/planner" user={user} name={name} onLogout={logout} onAuthenticate={() => setAuthOpen(true)}><Planner study={study} /></Workspace>} />
        <Route path="/videos" element={<Workspace title="Video library" active="/videos" user={user} name={name} onLogout={logout} onAuthenticate={() => setAuthOpen(true)}><VideoLibrary /></Workspace>} />
        <Route path="*" element={<Landing onStart={() => navigate('/dashboard')} />} />
      </Routes>
      <AuthModal open={authOpen} close={() => setAuthOpen(false)} onSuccess={completeSignIn} />
      <AnimatePresence>{welcomeName && <motion.div className="welcome-toast" initial={{ opacity: 0, y: -14, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }}><Sparkles size={17} /> Welcome to your learning space, {welcomeName}!</motion.div>}</AnimatePresence>
    </>
  )
}

function Landing({ onStart }: { onStart: () => void }) {
  const [faq, setFaq] = useState<number | null>(0)
  const features = [
    { icon: FileText, title: 'Understand every page', desc: 'Turn class notes and dense PDFs into explanations that make sense.' },
    { icon: BrainCircuit, title: 'Ask without hesitation', desc: 'Work through a tricky concept step by step with your AI study buddy.' },
    { icon: Trophy, title: 'Practice with purpose', desc: 'Build confidence with focused quizzes and clear answer explanations.' },
  ]
  return (
    <main className="landing">
      <section className="hero-section">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> YOUR PERSONAL AI LEARNING SPACE</div>
          <h1>Learn smarter.<br /><span>Play better.</span><br />Achieve more.</h1>
          <p className="hero-lead">A calmer, clearer way to learn. Get unstuck with AI, turn your notes into practice, and build study habits that last.</p>
          <div className="hero-buttons"><button className="button button-primary button-large" onClick={onStart}>Start learning <ArrowRight size={17} /></button><a className="button button-outline button-large" href="#features"><Compass size={17} /> Explore features</a></div>
          <div className="hero-note"><span className="avatars"><i>✦</i><i>⌘</i><i>∑</i></span><span>Made for curious minds, at every level</span></div>
        </div>
        <div className="hero-art" aria-label="Study dashboard preview">
          <div className="art-glow" />
          <motion.div className="float-pill pill-top" animate={{ y: [0, -8, 0] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}><span className="mini-icon mint"><Sparkles size={16} /></span><span><b>Concept clicked</b><small>One step at a time</small></span><CheckCircle2 className="pill-check" size={18} /></motion.div>
          <div className="preview-window">
            <div className="preview-top"><span className="preview-dots"><i /><i /><i /></span><span className="preview-label">YOUR STUDY SPACE</span><MoreHorizontal size={17} /></div>
            <div className="preview-body">
              <div className="preview-greeting"><div><small>A FRESH START, AT YOUR PACE</small><h3>Your learning space <span>✦</span></h3></div><div className="preview-avatar"><StudyLogo className="preview-logo" /></div></div>
              <div className="preview-progress"><div className="progress-ring"><span>✦</span></div><div><b>One small step<br />is still progress</b><small>Start where you are.</small></div><ArrowUpRight size={17} /></div>
              <div className="preview-subtitle">PICK UP WHERE YOU LEFT OFF</div>
              <div className="preview-lesson"><span className="lesson-symbol">∑</span><div><b>Explore a learning topic</b><small>Ask, read, and practice</small></div><ArrowRight size={16} /></div>
              <div className="preview-cards"><div><span className="tiny-tint purple"><Zap size={14} /></span><b>Build a streak</b><small>Keep showing up</small></div><div><span className="tiny-tint yellow"><Trophy size={14} /></span><b>Practice a little</b><small>One quiz at a time</small></div></div>
            </div>
          </div>
          <motion.div className="float-pill pill-bottom" animate={{ y: [0, 7, 0] }} transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}><span className="mini-icon lilac"><Flame size={16} /></span><span><b>Your pace is perfect</b><small>Consistency over intensity</small></span></motion.div>
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
        </div>
        <div className="hero-sparkle sparkle-a">✳</div><div className="hero-sparkle sparkle-b">✦</div>
      </section>
      <section className="trust-row"><span>ONE SPACE FOR EVERY STEP</span><div><span><BookOpen size={16} /> Learn deeply</span><span><Target size={16} /> Stay focused</span><span><Sparkles size={16} /> Grow confidently</span></div></section>
      <section className="feature-section" id="features"><div className="section-heading"><span className="eyebrow">LEARNING, REIMAGINED</span><h2>Everything you need to<br />move forward.</h2><p>Less tab switching, less second-guessing. More understanding.</p></div><div className="feature-grid">{features.map((feature, i) => <motion.article className="feature-card" key={feature.title} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} transition={{ delay: i * 0.1 }}><span className={`feature-icon feature-${i}`}><feature.icon size={21} /></span><h3>{feature.title}</h3><p>{feature.desc}</p><a href={i === 0 ? '/pdf' : i === 1 ? '/chat' : '/quiz'}>Explore <ArrowRight size={14} /></a></motion.article>)}</div></section>
      <section className="how-section" id="how"><div className="how-visual"><div className="how-orbit"><div className="how-core"><BrainCircuit size={35} /></div><div className="how-node node-one"><FileText size={17} /></div><div className="how-node node-two"><Sparkles size={17} /></div><div className="how-node node-three"><Check size={17} /></div></div><div className="how-quote">“I get it now.”<span>— the best feeling</span></div></div><div className="how-copy"><span className="eyebrow">A GENTLER WAY TO LEARN</span><h2>From “I don't get it”<br />to “I've got this.”</h2><p>Bring your material, pick a next step, and let Study AI help you connect the dots. You stay in control of how you learn.</p><div className="how-steps"><div><b>01</b><span><strong>Bring what you're learning</strong><small>Ask a question, upload notes, or choose a topic.</small></span></div><div><b>02</b><span><strong>Explore it together</strong><small>Get explanations tailored to your pace and language.</small></span></div><div><b>03</b><span><strong>Practice until it clicks</strong><small>Use quizzes and a simple plan to make progress.</small></span></div></div><button className="button button-primary" onClick={onStart}>Find your flow <ArrowRight size={16} /></button></div></section>
      <section className="cta-panel"><div className="cta-stars">✦ <span>✳</span> ✦</div><span className="eyebrow">YOUR NEXT CHAPTER STARTS HERE</span><h2>Big goals. Small steps.<br />Let's get started.</h2><p>Make today a little easier than yesterday.</p><button className="button button-white" onClick={onStart}>Start learning <ArrowRight size={16} /></button><div className="cta-orb orb-a" /><div className="cta-orb orb-b" /></section>
      <section className="faq-section" id="faq"><div className="faq-intro"><span className="eyebrow">GOOD QUESTIONS</span><h2>A few things<br />you might wonder.</h2><p>Still curious? Start a conversation in your study space.</p><button className="text-button" onClick={onStart}>Ask Study AI <ArrowRight size={15} /></button></div><div className="faq-list">{['What is Study AI?', 'Do I need to connect an AI service?', 'Can I study in Telugu?', 'Are my notes and conversations private?'].map((q, i) => <div className={`faq-item ${faq === i ? 'faq-open' : ''}`} key={q}><button onClick={() => setFaq(faq === i ? null : i)} aria-expanded={faq === i}><span>{q}</span><span className="faq-plus">{faq === i ? '−' : '+'}</span></button><AnimatePresence initial={false}>{faq === i && <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>{['Study AI is a focused learning workspace for asking questions, understanding PDFs, practicing concepts, and planning study sessions.', 'For AI-powered answers, connect a local Ollama model or a compatible hosted provider in the backend environment. The app does not invent answers when the service is unavailable.', 'Yes. Choose Telugu or Telugu-English in the study buddy to request explanations in the language that works best for you.', 'Private features require Firebase Authentication and owner-scoped Firestore access. In local preview mode, your planner stays in this browser; configure Firebase before using private cloud features.'][i]}</motion.p>}</AnimatePresence></div>)}</div></section>
      <footer className="footer"><Link to="/" className="brand"><StudyLogo className="brand-mark" /><span>study<span className="brand-ai">ai</span></span></Link><span>Learn at your pace. Built for your next breakthrough.</span><div><a href="#features">Features</a><a href="#how">How it works</a><a href="#faq">FAQ</a></div><small>© {copyrightYear} Study AI</small></footer>
    </main>
  )
}

function Workspace({ title, active, user, name, onLogout, onAuthenticate, children }: { title: string; active: string; user: User | null; name: string; onLogout: () => void; onAuthenticate: () => void; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)
  if (auth && !user) return <main className="auth-required"><div className="auth-required-card"><StudyLogo className="brand-mark" /><span className="eyebrow">YOUR STUDY SPACE</span><h1>Sign in to continue.</h1><p>Your dashboard and learning tools are protected by your Study AI account.</p><button className="button button-primary" onClick={onAuthenticate}>Sign in or create account <ArrowRight size={15} /></button><Link to="/" className="text-button">Back to home</Link></div></main>
  return <div className="workspace">
    <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''}`}><Link to="/" className="brand sidebar-brand"><StudyLogo className="brand-mark" />{!collapsed && <span>study<span className="brand-ai">ai</span></span>}</Link>
      <div className="side-label">{!collapsed && 'YOUR SPACE'}</div><nav className="side-nav">{navItems.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} title={collapsed ? label : undefined} className={({ isActive }: { isActive: boolean }) => `side-link ${isActive ? 'side-link-active' : ''}`}><Icon size={18} /><span>{label}</span>{to === '/chat' && <i className="side-new">NEW</i>}</NavLink>)}</nav>
      {!collapsed && <div className="sidebar-bottom"><div className="sidebar-tip"><span><Sparkles size={16} /></span><b>Small steps count.</b><p>Every focused minute is a step forward.</p></div><div className="side-profile"><div className="profile-avatar">{name.charAt(0).toUpperCase()}</div><div className="profile-name"><b>{name}</b><small>{user ? 'Student account' : 'Local preview'}</small></div><button title="Sign out" className="icon-btn small-icon" onClick={onLogout}><LogOut size={15} /></button></div></div>}
      <button className="collapse-btn" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}</button>
    </aside>
    <main className="workspace-main"><header className="workspace-header"><div><div className="breadcrumb"><Link to="/">Home</Link><ChevronRight size={13} /><span>{title}</span></div><h1>{title}</h1></div><div className="workspace-header-actions"><div className="search-box"><Search size={16} /><input placeholder="Search your space" aria-label="Search your space" /></div><button className="icon-btn notification-btn" aria-label="Notifications"><Bell size={18} /><i /></button><div className="profile-avatar header-avatar">{name.charAt(0).toUpperCase()}</div></div></header><div className="workspace-content" key={active}>{children}</div></main>
  </div>
}

function PageIntro({ eyebrow, title, description, right }: { eyebrow?: string; title: string; description: string; right?: React.ReactNode }) {
  return <motion.div className="page-intro" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, ease: 'easeOut' }}><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2><p>{description}</p></div>{right}</motion.div>
}

function Dashboard({ name, study }: { name: string; study: ReturnType<typeof useStudyState> }) {
  const done = study.tasks.filter((task) => task.done).length
  return <div className="dashboard-page">
    <motion.div className="welcome-strip" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.48, ease: 'easeOut' }}><div><span className="eyebrow">A FRESH PAGE, A FRESH START</span><h2>Welcome back, {name} <span>✦</span></h2><p>Pick one thing to focus on. You've got this.</p></div><div className="welcome-badges"><div className="welcome-mark"><GraduationCap size={43} /></div><span className="xp-level"><Zap size={12} /> LEVEL {Math.floor(study.xp / 100) + 1} · {study.xp} XP</span></div></motion.div>
    <div className="stat-grid"><StatCard icon={Clock3} label="Focus time" value={`${study.focusMinutes} min`} note={study.focusMinutes ? 'Focused time on this device' : 'Complete a focus session to track it'} tint="lavender" /><StatCard icon={CheckCircle2} label="Tasks done" value={`${done}`} note={study.tasks.length ? 'Keep your momentum' : 'Add your first study task'} tint="mint" /><StatCard icon={Trophy} label="Quizzes completed" value={`${study.quizCount}`} note={study.quizCount ? 'Your practice adds up' : 'Try a quick practice round'} tint="peach" /><StatCard icon={Flame} label="Study streak" value={`${study.streakDays} days`} note={study.streakDays ? 'A streak is built one day at a time' : 'Complete a task or focus session today'} tint="blue" /></div>
    <div className="dashboard-grid"><section className="panel progress-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR JOURNEY</span><h3>Learning progress</h3></div><button className="select-pill">This week <ChevronDown size={14} /></button></div><div className="empty-chart"><div className="chart-grid"><span /><span /><span /><span /></div><div className="chart-empty-icon"><ArrowUpRight size={22} /></div><b>Your progress starts here</b><p>Complete a task or practice quiz and your learning activity will appear here.</p><Link className="text-button" to="/planner">Plan a study session <ArrowRight size={14} /></Link></div></section>
    <section className="panel goals-panel"><div className="panel-heading"><div><span className="eyebrow">TODAY</span><h3>Your study goals</h3></div><Link to="/planner" className="panel-link">View planner <ArrowRight size={14} /></Link></div>{study.tasks.length ? <div className="goal-list">{study.tasks.slice(0, 4).map((task) => <div className="goal-row" key={task.id}><span className={task.done ? 'goal-check checked' : 'goal-check'}>{task.done && <Check size={13} />}</span><div><b className={task.done ? 'task-done' : ''}>{task.title}</b><small>{task.subject}</small></div></div>)}</div> : <div className="goal-empty"><div className="goal-empty-icon"><Target size={22} /></div><b>Make room for what matters</b><p>Set a small study goal for today and take it one step at a time.</p><Link to="/planner" className="button button-outline">Create a goal <Plus size={15} /></Link></div>}</section>
    <section className="panel subject-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR SUBJECTS</span><h3>Keep learning</h3></div><span className="soft-chip">Ready when you are</span></div><div className="subject-empty">{[{ icon: '∑', name: 'Mathematics', color: 'sub-purple' }, { icon: '⚛', name: 'Science', color: 'sub-blue' }, { icon: '⌘', name: 'Computer science', color: 'sub-peach' }].map((s) => <div className="subject-row" key={s.name}><span className={`subject-symbol ${s.color}`}>{s.icon}</span><div><b>{s.name}</b><small>No sessions yet</small></div><div className="subject-bar"><i style={{ width: '0%' }} /></div><span className="subject-percent">—</span></div>)}</div></section>
    <section className="next-card"><div className="next-card-icon"><Sparkles size={19} /></div><span className="eyebrow">YOUR NEXT STEP</span><h3>What would you like to learn?</h3><p>Upload a PDF, ask a question, or start with a quick quiz.</p><div><Link to="/pdf" className="button button-white">Open a PDF <ArrowRight size={15} /></Link><Link to="/chat" className="next-text-link">Ask a question</Link></div><div className="next-deco">✳</div></section></div>
  </div>
}

function StatCard({ icon: Icon, label, value, note, tint }: { icon: IconType; label: string; value: string; note: string; tint: string }) {
  return <motion.div className="stat-card" initial={{ opacity: 0, y: 13 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.35 }} whileHover={{ y: -4 }} transition={{ duration: 0.38, ease: 'easeOut' }}><span className={`stat-icon ${tint}`}><Icon size={18} /></span><span className="stat-label">{label}</span><strong>{value}</strong><small>{note}</small></motion.div>
}

function PdfTutor() {
  const [file, setFile] = useState<File | null>(null)
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null)
  const [pageNumber, setPageNumber] = useState(1)
  const [pageCount, setPageCount] = useState(0)
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [mode, setMode] = useState('simple')
  const inputRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const navigate = useNavigate()
  const handleFile = async (selected?: File) => {
    if (!selected) return
    setDragActive(false)
    setError(''); setAnswer('')
    if (selected.type !== 'application/pdf') { setError('Please choose a PDF file.'); return }
    if (selected.size > 20 * 1024 * 1024) { setError('This PDF is over 20 MB. Choose a smaller file.'); return }
    setBusy(true)
    try {
      const pdfjs = await import('pdfjs-dist')
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
      const buffer = await selected.arrayBuffer()
      const doc = await pdfjs.getDocument({ data: buffer }).promise
      let extracted = ''
      for (let pageNum = 1; pageNum <= Math.min(doc.numPages, 30); pageNum++) {
        const page = await doc.getPage(pageNum)
        const content = await page.getTextContent()
        extracted += `\n[Page ${pageNum}]\n${content.items.map((item) => 'str' in item ? item.str : '').join(' ')}`
      }
      if (!extracted.trim()) { setError('No selectable text was found. This may be a scanned PDF; OCR is not configured in this workspace.'); setBusy(false); return }
      setFile(selected); setPdfDocument(doc); setPageCount(doc.numPages); setPageNumber(1); setText(extracted.slice(0, 30000))
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not read this PDF.') }
    finally { setBusy(false) }
  }
  const explain = async (action: 'explain' | 'summary' | 'questions' | 'notes') => {
    if (!text) return
    setBusy(true); setError('')
    try {
      const result = await apiRequest<{ explanation: string }>('/api/ai/explain', { method: 'POST', body: JSON.stringify({ text, action, language: mode }) })
      setAnswer(result.explanation)
    } catch (e) { setError(e instanceof Error ? e.message : 'The AI service could not complete this request.') }
    finally { setBusy(false) }
  }
  const generateQuiz = async () => {
    if (!text) return
    setBusy(true); setError('')
    try {
      const result = await apiRequest<{ questions: QuizQuestion[] }>('/api/ai/quiz', { method: 'POST', body: JSON.stringify({ text, count: 5, difficulty: 'medium' }) })
      navigate('/quiz', { state: { questions: result.questions } })
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not generate a quiz from this PDF.') }
    finally { setBusy(false) }
  }
  useEffect(() => {
    let cancelled = false
    let renderTask: RenderTask | undefined
    const renderPage = async () => {
      if (!pdfDocument || !canvasRef.current) return
      try {
        const page = await pdfDocument.getPage(pageNumber)
        const viewport = page.getViewport({ scale: 1.2 })
        const canvas = canvasRef.current
        const context = canvas?.getContext('2d')
        if (!canvas || !context || cancelled) return
        canvas.width = viewport.width
        canvas.height = viewport.height
        renderTask = page.render({ canvas, canvasContext: context, viewport })
        await renderTask.promise
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not render this PDF page.')
      }
    }
    void renderPage()
    return () => { cancelled = true; renderTask?.cancel() }
  }, [pdfDocument, pageNumber])
  return <div className="tool-page">
    <PageIntro eyebrow="LEARN FROM YOUR MATERIAL" title="Make your notes make sense." description="Upload a PDF and explore it with clear explanations, summaries, and practice prompts." />
    {!file ? <div className={`upload-zone ${busy ? 'upload-busy' : ''} ${dragActive ? 'upload-drag-active' : ''}`} onClick={() => inputRef.current?.click()} onDragEnter={(e) => { e.preventDefault(); setDragActive(true) }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDragActive(false) }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void handleFile(e.dataTransfer.files[0]) }} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click() }}><input ref={inputRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => void handleFile(e.target.files?.[0])} /><span className="upload-icon"><CloudUpload size={27} /></span><b>{busy ? 'Reading your PDF…' : dragActive ? 'Release to add your PDF' : 'Drop your PDF here, or browse'}</b><p>PDF only · Up to 20 MB · First 30 pages are extracted locally</p><button className="button button-primary" type="button" onClick={(e) => { e.stopPropagation(); inputRef.current?.click() }}><Upload size={15} /> Choose a PDF</button>{error && <div className="inline-error">{error}</div>}</div> :
      <div className="pdf-workspace"><div className="pdf-doc-panel"><div className="doc-toolbar"><span><FileText size={17} /> {file.name}</span><button className="icon-btn" onClick={() => { setFile(null); setPdfDocument(null); setText(''); setAnswer(''); setError(''); setPageNumber(1); setPageCount(0) }} aria-label="Close document"><X size={17} /></button></div><div className="pdf-canvas-wrap"><canvas ref={canvasRef} aria-label={`PDF page ${pageNumber}`} /><div className="pdf-page-controls"><button className="icon-btn" aria-label="Previous PDF page" disabled={pageNumber <= 1} onClick={() => setPageNumber((n) => Math.max(1, n - 1))}><ChevronLeft size={16} /></button><span>Page {pageNumber} of {pageCount}</span><button className="icon-btn" aria-label="Next PDF page" disabled={pageNumber >= pageCount} onClick={() => setPageNumber((n) => Math.min(pageCount, n + 1))}><ChevronRight size={16} /></button></div></div><div className="pdf-source-caption"><b>{file.name}</b><small>{(file.size / 1024 / 1024).toFixed(1)} MB · Text extracted locally</small></div></div><div className="pdf-ai-panel"><div className="doc-toolbar"><span><Sparkles size={17} /> AI learning assistant</span><select value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Explanation language"><option value="simple">Simple English</option><option value="Telugu">తెలుగు</option><option value="Telugu-English">Telugu-English</option><option value="Hindi">हिन्दी</option></select></div><div className="pdf-ai-content">{answer ? <div className="ai-answer"><div className="answer-label"><Sparkles size={15} /> Study AI</div><p>{answer}</p></div> : <div className="pdf-empty"><span><BrainCircuit size={25} /></span><b>Let's explore your material</b><p>Choose an action and the AI will work with the text extracted from your PDF.</p></div>}{error && <div className="inline-error">{error}</div>}{busy && <div className="typing-state"><i /><i /><i /> Working with your material…</div>}</div><div className="pdf-actions">{[['explain', 'Explain simply'], ['summary', 'Summarize'], ['questions', 'Exam questions'], ['notes', 'Revision notes']].map(([action, label]) => <button key={action} disabled={busy} className="button button-outline" onClick={() => void explain(action as 'explain' | 'summary' | 'questions' | 'notes')}><Sparkles size={14} />{label}</button>)}<button disabled={busy} className="button button-primary" onClick={() => void generateQuiz()}><Trophy size={14} /> Generate quiz</button></div><p className="privacy-note"><CheckCircle2 size={13} /> PDF text is extracted in your browser and only sent when you request an AI action.</p></div></div>}
  </div>
}

const sampleQuestions: QuizQuestion[] = [
  { question: 'Which of these best describes the role of a derivative in calculus?', choices: ['The total area under a curve', 'The instantaneous rate of change', 'The average value of a function', 'The inverse of an integral'], answer: 1, explanation: 'A derivative measures how quickly a function changes at a specific point — its instantaneous rate of change.' },
  { question: 'If f(x) = x², what is f′(x)?', choices: ['x', '2x', 'x²', '2'], answer: 1, explanation: 'By the power rule, the derivative of xⁿ is n·xⁿ⁻¹. So the derivative of x² is 2x.' },
  { question: 'At a local maximum of a smooth function, what is usually true about its derivative?', choices: ['It is zero', 'It is always positive', 'It is undefined', 'It equals the function value'], answer: 0, explanation: 'At a smooth local maximum, the tangent line is horizontal, so the derivative is zero (though a zero derivative alone does not guarantee a maximum).' },
]

function QuizArena({ onComplete }: { onComplete: () => void }) {
  const location = useLocation()
  const routeQuestions = (location.state as { questions?: QuizQuestion[] } | null)?.questions
  const [index, setIndex] = useState(-1)
  const [selected, setSelected] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [finished, setFinished] = useState(false)
  const questions = routeQuestions?.length ? routeQuestions : sampleQuestions
  const answer = (choice: number) => {
    if (selected !== null) return
    setSelected(choice)
    if (choice === questions[index].answer) setScore((n) => n + 1)
  }
  const next = () => {
    if (index + 1 >= questions.length) { setFinished(true); onComplete(); return }
    setIndex(index + 1); setSelected(null)
  }
  const restart = () => { setIndex(-1); setSelected(null); setScore(0); setFinished(false) }
  return <div className="tool-page"><PageIntro eyebrow="PRACTICE MAKES PROGRESS" title="A little challenge, a lot of learning." description="Try a short calculus round. Every answer comes with an explanation." /><div className="quiz-shell">
    {index < 0 && !finished ? <div className="quiz-start"><div className="quiz-banner"><span className="quiz-banner-icon"><Trophy size={25} /></span><span className="eyebrow">{routeQuestions?.length ? 'GENERATED FROM YOUR PDF' : 'QUICK PRACTICE'}</span><h3>{routeQuestions?.length ? 'Your PDF practice round' : 'Calculus fundamentals'}</h3><p>{routeQuestions?.length ? `${questions.length} questions created from the text in your uploaded PDF.` : 'Three questions to revisit the foundations. No pressure—just practice.'}</p><div className="quiz-meta"><span><CircleHelp size={15} /> {questions.length} questions</span><span><Clock3 size={15} /> About {Math.max(1, questions.length)} minutes</span><span><Zap size={15} /> Explanation after each answer</span></div><button className="button button-primary button-large" onClick={() => setIndex(0)}>Begin practice <ArrowRight size={17} /></button></div><div className="quiz-side-note"><Sparkles size={18} /><p>Learning isn't about getting everything right the first time. It's about understanding a little more each time.</p></div></div> : finished ? <div className="quiz-finished"><div className="confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ '--i': i } as React.CSSProperties} />)}</div><span className="finished-icon"><Trophy size={28} /></span><span className="eyebrow">ROUND COMPLETE</span><h3>Look at you, showing up.</h3><p>You got <b>{score} out of {questions.length}</b> correct — that's {Math.round(score / questions.length * 100)}% accuracy.</p><div className="finished-actions"><button className="button button-primary" onClick={restart}>Play again <ArrowRight size={15} /></button><Link className="button button-outline" to="/planner">Plan a study session</Link></div></div> : <div className="question-card"><div className="question-top"><span>QUESTION {index + 1} <i>/ {questions.length}</i></span><button className="text-button" onClick={restart}><X size={15} /> Exit</button></div><div className="quiz-progress-track"><i style={{ width: `${(index + 1) / questions.length * 100}%` }} /></div><div className="question-body"><span className="subject-pill">STUDY ROUND</span><h3>{questions[index].question}</h3><div className="answer-options">{questions[index].choices.map((choice, i) => <button key={choice} onClick={() => answer(i)} disabled={selected !== null} className={`answer-option ${selected === i ? (i === questions[index].answer ? 'answer-correct' : 'answer-incorrect') : selected !== null && i === questions[index].answer ? 'answer-correct' : ''}`}><span className="choice-letter">{String.fromCharCode(65 + i)}</span>{choice}{selected !== null && i === questions[index].answer && <CheckCircle2 size={18} />}</button>)}</div>{selected !== null && <motion.div className="answer-explanation" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><b>{selected === questions[index].answer ? 'Exactly right!' : 'Good try — here’s the idea.'}</b><p>{questions[index].explanation}</p></motion.div>}<div className="question-footer"><span>{score} correct so far</span>{selected !== null && <button className="button button-primary" onClick={next}>{index + 1 === questions.length ? 'See results' : 'Next question'} <ArrowRight size={15} /></button>}</div></div></div>}
  </div></div>
}

function StudyChat({ user }: { user: User | null }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [language, setLanguage] = useState('English')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [recording, setRecording] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const send = async (e?: FormEvent, prompt?: string) => {
    e?.preventDefault()
    const question = (prompt ?? input).trim()
    if (!question || busy) return
    setInput(''); setError('')
    const next = [...messages, { role: 'user' as const, content: question }]
    setMessages(next); setBusy(true)
    try {
      const result = await apiRequest<{ answer: string }>('/api/ai/chat', { method: 'POST', body: JSON.stringify({ messages: next, language }) })
      setMessages((current) => [...current, { role: 'assistant', content: result.answer }])
    } catch (e) {
      setInput(question)
      setError(e instanceof Error ? e.message : 'Could not reach the AI service.')
    }
    finally { setBusy(false) }
  }
  const startListening = () => {
    const speechWindow = window as SpeechWindow
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!SpeechRecognition) { setError('Voice input is not supported in this browser. You can still type your question.'); return }
    setError('')
    const recognition = new SpeechRecognition()
    recognition.lang = language === 'Hindi' ? 'hi-IN' : language === 'Telugu' || language === 'Telugu-English' ? 'te-IN' : 'en-IN'
    recognition.continuous = false
    recognition.interimResults = true
    recognition.onresult = (event) => {
      const transcript = Array.from({ length: event.results.length - event.resultIndex }, (_, i) => {
        const result = event.results[event.resultIndex + i]
        return result?.[0]?.isFinal ? result[0].transcript : ''
      }).filter(Boolean).join(' ')
      if (transcript) setInput((current) => `${current} ${transcript}`.trim())
    }
    recognition.onerror = (event) => {
      setError(event.error === 'not-allowed' ? 'Microphone access was denied. Allow microphone access or type your question.' : 'Voice input stopped. You can continue by typing.')
      setRecording(false)
    }
    recognition.onend = () => setRecording(false)
    recognitionRef.current = recognition
    setRecording(true)
    recognition.start()
  }
  const speak = (text: string) => {
    if (!('speechSynthesis' in window)) { setError('Text-to-speech is not supported in this browser.'); return }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = language === 'Hindi' ? 'hi-IN' : language === 'Telugu' || language === 'Telugu-English' ? 'te-IN' : 'en-IN'
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(utterance)
  }
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text) }
    catch { setError('Could not copy this response. Check clipboard permissions.') }
  }
  useEffect(() => () => {
    recognitionRef.current?.stop()
    window.speechSynthesis?.cancel()
  }, [])
  return <div className="chat-page tool-page">
    <PageIntro eyebrow="ASK, EXPLORE, UNDERSTAND" title="Your study buddy is listening." description="Ask a question and explore the answer at your own pace." right={<select className="select-pill" value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Response language"><option>English</option><option>Telugu</option><option>Telugu-English</option><option>Hindi</option></select>} />
    <div className="chat-shell">
      <div className="chat-messages">
        {messages.length === 0 ? <motion.div className="chat-welcome" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}>
          <div className="chat-sparkle"><BrainCircuit size={24} /></div><span className="eyebrow">NO QUESTION IS TOO SMALL</span><h3>What are you curious about?</h3><p>I'll help you break it down, one step at a time.</p>
          <div className="suggestion-list">{['Explain photosynthesis in simple terms', 'How do I solve a quadratic equation?', 'Binary search tree ante emi? Easy ga explain chey.'].map((question, i) => <motion.button key={question} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} onClick={() => void send(undefined, question)}><Sparkles size={14} />{question}<ArrowUpRight size={14} /></motion.button>)}</div>
        </motion.div> : <div className="message-list">
          {messages.map((message, i) => <motion.div key={i} className={`chat-message ${message.role === 'user' ? 'message-user' : ''}`} initial={{ opacity: 0, y: 10, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.28 }}>
            <span className="message-avatar">{message.role === 'assistant' ? <BrainCircuit size={15} /> : 'Y'}</span>
            <div className="message-content"><small>{message.role === 'assistant' ? 'STUDY AI' : 'YOU'}</small><p>{message.content}</p>
              {message.role === 'assistant' && <div className="message-tools"><button className="icon-btn small-icon" onClick={() => void copy(message.content)} aria-label="Copy response"><Copy size={14} /></button><button className="icon-btn small-icon" onClick={() => speak(message.content)} aria-label="Read response aloud"><Volume2 size={14} /></button></div>}
            </div>
          </motion.div>)}
          {busy && <motion.div className="chat-message" initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }}><span className="message-avatar"><BrainCircuit size={15} /></span><div className="typing-state"><i /><i /><i /> Thinking it through…</div></motion.div>}
        </div>}
        {error && <motion.div className="inline-error chat-error" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>{error}</motion.div>}
      </div>
      <form className="chat-composer" onSubmit={(e) => void send(e)}>
        <button type="button" className={`voice-button ${recording ? 'voice-recording' : ''}`} onClick={() => recording ? recognitionRef.current?.stop() : startListening()} aria-label={recording ? 'Stop voice input' : 'Start voice input'} title={recording ? 'Stop listening' : 'Ask with your voice'}>{recording ? <MicOff size={17} /> : <Mic size={17} />}</button>
        {recording && <span className="voice-wave" aria-label="Listening"><i /><i /><i /><i /><i /></span>}
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={recording ? 'Listening… say your question' : 'Ask anything you’re learning…'} aria-label="Message the AI study buddy" />
        {speaking && <button type="button" className="voice-button" onClick={() => { window.speechSynthesis.cancel(); setSpeaking(false) }} aria-label="Stop speaking"><Volume2 size={16} /></button>}
        <button className="button button-primary" aria-label="Send message" disabled={busy || !input.trim()}><Send size={17} /></button>
        <small>AI can make mistakes. Check important information with your course materials.</small>
      </form>
    </div>
    <div className="chat-privacy"><span><CheckCircle2 size={14} /> Private by design</span><span>{user ? 'Signed in with Firebase' : 'Connect Firebase to enable private chat history'}</span></div>
  </div>
}

function Planner({ study }: { study: ReturnType<typeof useStudyState> }) {
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('General')
  const [minutes, setMinutes] = useState(25)
  const [minutesDraft, setMinutesDraft] = useState('25')
  const [seconds, setSeconds] = useState(25 * 60)
  const [running, setRunning] = useState(false)
  const [sessionComplete, setSessionComplete] = useState(0)
  const [cameraEnabled, setCameraEnabled] = useState(false)
  const [cameraAlert, setCameraAlert] = useState('')
  const [soundError, setSoundError] = useState('')
  const audioContext = useRef<AudioContext | null>(null)
  const { addFocusMinutes } = study
  const triggerBuzzer = useCallback((kind: 'camera' | 'timer') => {
    void playFocusBuzzer(audioContext.current, kind).then(
      () => setSoundError(''),
      (error: unknown) => setSoundError(error instanceof Error ? `Buzzer could not play: ${error.message}` : 'Buzzer could not play. Check browser audio settings.'),
    )
  }, [])
  const onCameraAlert = useCallback((alert: 'away' | 'eyes-closed') => {
    triggerBuzzer('camera')
    setCameraAlert(alert === 'away' ? 'You seem to be away from your study screen.' : 'Prolonged eye closure detected; consider taking a break.')
  }, [triggerBuzzer])
  useEffect(() => {
    if (!running) return
    const timer = window.setTimeout(() => {
      if (seconds <= 1) {
        setSeconds(0)
        setRunning(false)
        setSessionComplete((count) => count + 1)
        addFocusMinutes(minutes)
        triggerBuzzer('timer')
      } else {
        setSeconds(seconds - 1)
      }
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [running, seconds, minutes, addFocusMinutes, triggerBuzzer])
  useEffect(() => () => { void audioContext.current?.close() }, [])
  const addTask = (e: FormEvent) => { e.preventDefault(); if (!title.trim()) return; study.setTasks((current) => [...current, { id: crypto.randomUUID(), title: title.trim(), subject, done: false }]); setTitle('') }
  const toggle = (id: string) => {
    const task = study.tasks.find((item) => item.id === id)
    if (task && !task.done) study.recordStudyDay()
    study.setTasks((current) => current.map((item) => item.id === id ? { ...item, done: !item.done } : item))
  }
  const remove = (id: string) => study.setTasks((current) => current.filter((task) => task.id !== id))
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  const reset = () => { setRunning(false); setSeconds(minutes * 60); setCameraAlert('') }
  const changeMinutes = (value: string) => {
    setMinutesDraft(value)
    const parsed = Number(value)
    if (value && Number.isInteger(parsed) && parsed >= 1 && parsed <= 1440) {
      setMinutes(parsed)
      setSeconds(parsed * 60)
    }
  }
  const commitMinutes = () => {
    const parsed = Number(minutesDraft)
    if (!minutesDraft || !Number.isInteger(parsed) || parsed < 1) {
      setMinutesDraft(String(minutes))
      return
    }
    const normalized = Math.min(parsed, 1440)
    setMinutes(normalized)
    setSeconds(normalized * 60)
    setMinutesDraft(String(normalized))
  }
  const toggleTimer = () => {
    if (running) {
      setRunning(false)
      return
    }
    if (seconds === 0) {
      reset()
      return
    }
    const context = audioContext.current ?? new AudioContext()
    audioContext.current = context
    void context.resume().then(
      () => setSoundError(''),
      (error: unknown) => setSoundError(error instanceof Error ? `Buzzer could not play: ${error.message}` : 'Buzzer could not play. Check browser audio settings.'),
    )
    setCameraAlert('')
    setRunning(true)
  }
  return (
    <div className="tool-page">
      <PageIntro eyebrow="MAKE A PLAN THAT FITS YOUR DAY" title="Your next small step." description="Plan locally in this browser, then focus on one thing at a time." />
      <div className="planner-grid">
        <section className="panel tasks-panel">
          <div className="panel-heading"><div><span className="eyebrow">YOUR TASKS</span><h3>A little at a time</h3></div><span className="soft-chip">{study.tasks.filter((t) => t.done).length}/{study.tasks.length} complete</span></div>
          <form className="add-task-form" onSubmit={addTask}>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What would you like to study?" aria-label="Study task" />
            <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Task subject"><option>General</option><option>Mathematics</option><option>Science</option><option>Computer science</option><option>Languages</option></select>
            <button className="button button-primary" aria-label="Add study task"><Plus size={16} /> Add</button>
          </form>
          {study.tasks.length ? (
            <div className="planner-task-list">{study.tasks.map((task) => <div className="planner-task" key={task.id}><button className={`goal-check ${task.done ? 'checked' : ''}`} aria-label={task.done ? 'Mark incomplete' : 'Mark complete'} onClick={() => toggle(task.id)}>{task.done && <Check size={13} />}</button><div><b className={task.done ? 'task-done' : ''}>{task.title}</b><small>{task.subject}</small></div><button className="icon-btn small-icon task-delete" onClick={() => remove(task.id)} aria-label="Delete task"><X size={15} /></button></div>)}</div>
          ) : <div className="planner-empty"><Target size={23} /><b>No tasks yet</b><p>Add one small, specific task to get started.</p></div>}
        </section>
        <section className="pomodoro-card">
          <span className="eyebrow">FOCUS TIMER</span>
          <h3>One thing at a time.</h3>
          <p>Take a focused block, then give yourself a break.</p>
          <div className="timer-wrap"><div className="timer-ring"><div><strong>{time}</strong><small>{running ? 'FOCUSING' : seconds === 0 ? 'SESSION DONE' : 'READY WHEN YOU ARE'}</small></div></div></div>
          <div className="timer-controls">
            <button className="button button-white" onClick={toggleTimer}>{running ? 'Pause' : seconds === 0 ? 'Start again' : 'Start focus'} <Play size={14} /></button>
            <button className="icon-btn timer-reset" onClick={reset} aria-label="Reset timer"><ArrowDown size={16} /></button>
          </div>
          <div className="timer-settings">
            <label>Session (min) <input aria-label="Session length in minutes" type="number" min={1} max={1440} step={1} value={minutesDraft} onChange={(event) => changeMinutes(event.target.value)} onBlur={commitMinutes} disabled={running} /></label>
            <span><CheckCircle2 size={14} /> {sessionComplete} completed this visit</span>
          </div>
          <div className="focus-alert-note"><Volume2 size={13} /> Buzzer sounds when the timer ends.</div>
          {soundError && <p className="focus-camera-alert" role="alert">{soundError}</p>}
          <label className="focus-camera-toggle"><input type="checkbox" checked={cameraEnabled} onChange={(event) => { setCameraEnabled(event.target.checked); setCameraAlert('') }} /><span>Camera alerts</span><small>Optional · processed on this device only</small></label>
          {cameraEnabled && <FocusCameraMonitor active={running} awayAfterSeconds={10} eyesClosedAfterSeconds={20} onAlert={onCameraAlert} />}
          {cameraAlert && <p className="focus-camera-alert" role="status">{cameraAlert}</p>}
        </section>
      </div>
    </div>
  )
}

function playFocusBuzzer(context: AudioContext | null, kind: 'camera' | 'timer'): Promise<void> {
  if (!context) return Promise.reject(new Error('Audio is unavailable in this browser.'))
  const ready = context.state === 'running' ? Promise.resolve() : context.resume()
  return ready.then(() => {
    if (context.state !== 'running') throw new Error('Browser audio is not enabled. Check your sound settings and start focus again.')
    const pattern = kind === 'timer' ? [0, 0.28, 0.56] : [0, 0.22]
    pattern.forEach((offset) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const startAt = context.currentTime + offset
      oscillator.type = 'square'
      oscillator.frequency.value = kind === 'timer' ? 760 : 620
      gain.gain.setValueAtTime(0.0001, startAt)
      gain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.18)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(startAt)
      oscillator.stop(startAt + 0.19)
    })
  })
}

function VideoLibrary() {
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('English')
  const [videos, setVideos] = useState<{ id: string; title: string; channel: string; thumbnail: string; duration?: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const search = async (e?: FormEvent, subject?: string) => {
    e?.preventDefault()
    const q = (subject ?? query).trim()
    if (!q) return
    setQuery(q); setBusy(true); setError('')
    try {
      const result = await apiRequest<{ videos: typeof videos }>('/api/videos/search', { method: 'POST', body: JSON.stringify({ query: q, language }) })
      setVideos(result.videos)
      if (result.videos.length === 0) setError('No videos were returned. Check the YouTube API configuration or try another topic.')
    } catch (e) { setVideos([]); setError(e instanceof Error ? e.message : 'Video search is unavailable.') }
    finally { setBusy(false) }
  }
  return <div className="tool-page"><PageIntro eyebrow="WATCH, PAUSE, UNDERSTAND" title="A good lesson can make it click." description="Search for real educational videos. Links and thumbnails come from YouTube, never generated." right={<select className="select-pill" value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Video language"><option>English</option><option>Telugu</option></select>} /><form className="video-search" onSubmit={(e) => void search(e)}><Search size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a topic, e.g. photosynthesis" aria-label="Search lesson videos" /><button className="button button-primary" disabled={busy || !query.trim()}>{busy ? 'Searching…' : 'Find lessons'} <ArrowRight size={15} /></button></form>{error && <div className="inline-error video-error">{error}{error.includes('YOUTUBE_API_KEY') && <span> Add a YouTube Data API key in the backend .env file.</span>}</div>}{videos.length > 0 ? <div className="video-grid">{videos.map((video) => <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`} target="_blank" rel="noreferrer" className="video-card" key={video.id}><img src={video.thumbnail} alt="" /><span className="video-play"><Play size={17} fill="currentColor" /></span><div><b>{video.title}</b><small>{video.channel} {video.duration && `· ${video.duration}`}</small></div><ArrowUpRight size={15} /></a>)}</div> : !error && <div className="video-empty"><span><Headphones size={25} /></span><b>Your next great lesson is out there</b><p>Search by subject or topic to find real YouTube lessons. YouTube API configuration is required.</p><div>{['Algebra basics', 'Introduction to biology', 'Python for beginners'].map((suggestion) => <button key={suggestion} className="topic-chip" onClick={() => void search(undefined, suggestion)}>{suggestion} <ArrowUpRight size={13} /></button>)}</div></div>}</div>
}

function AuthModal({ open, close, onSuccess }: { open: boolean; close: () => void; onSuccess: (user: User) => void }) {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login')
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const handle = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setNotice('')
    const firebaseAuth = auth
    if (!firebaseAuth) {
      setError('Firebase is not configured. Add the VITE_FIREBASE_* values from .env.example to enable account sign-in.')
      return
    }
    if (mode === 'reset' && !email.trim()) { setError('Enter your email address first.'); return }
    if (mode === 'signup' && fullName.trim().length < 2) { setError('Enter your full name.'); return }
    if (mode !== 'reset' && password.length < 8) { setError('Use a password with at least 8 characters.'); return }
    if (mode === 'signup' && password !== confirmPassword) { setError('The passwords do not match.'); return }
    if (mode === 'signup' && !acceptedTerms) { setError('Please accept the terms and privacy notice to continue.'); return }
    setBusy(true)
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(firebaseAuth, email.trim())
        setNotice('Password reset email sent. Check your inbox.')
      } else {
        await setPersistence(firebaseAuth, remember ? browserLocalPersistence : browserSessionPersistence)
        if (mode === 'signup') {
          const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password)
          await updateProfile(credential.user, { displayName: fullName.trim() })
          await sendEmailVerification(credential.user)
          onSuccess(credential.user)
        } else {
          const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password)
          onSuccess(credential.user)
        }
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not complete sign-in.') }
    finally { setBusy(false) }
  }
  const continueWithGoogle = async () => {
    const firebaseAuth = auth
    if (!firebaseAuth) { setError('Firebase is not configured.'); return }
    setError('')
    setBusy(true)
    try {
      await setPersistence(firebaseAuth, remember ? browserLocalPersistence : browserSessionPersistence)
      const credential = await signInWithPopup(firebaseAuth, googleProvider)
      onSuccess(credential.user)
    } catch (e) { setError(e instanceof Error ? e.message : 'Google sign-in failed.') }
    finally { setBusy(false) }
  }
  const switchMode = (next: 'login' | 'signup') => {
    setMode(next)
    setError('')
    setNotice('')
  }
  return <AnimatePresence>{open && <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e: ReactMouseEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) close() }}>
    <motion.div className="auth-modal auth-modal-split" role="dialog" aria-modal="true" aria-labelledby="auth-title" initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.98 }}>
      <button className="icon-btn modal-close" onClick={close} aria-label="Close sign in"><X size={19} /></button>
      <section className="auth-promo"><StudyLogo className="auth-promo-logo" /><span className="eyebrow">STUDY AI · YOUR LEARNING SPACE</span><h2>Your AI-powered learning journey starts here.</h2><p>Understand more, practice with purpose, and keep your learning moving forward.</p><div className="auth-promo-orbit"><BookOpen size={24} /><Sparkles size={16} /><BrainCircuit size={31} /></div><div className="auth-promo-foot"><span /><span /><span />Made for curious minds</div></section>
      <section className="auth-form-panel"><span className="eyebrow">{mode === 'signup' ? 'CREATE YOUR SPACE' : mode === 'reset' ? 'ACCOUNT RECOVERY' : 'WELCOME BACK'}</span><h2 id="auth-title">{mode === 'signup' ? 'Start learning.' : mode === 'reset' ? 'Reset your password.' : 'Good to have you back.'}</h2><p>{auth ? 'Sign in to continue to your private study space.' : 'Connect Firebase to enable a private, persistent account.'}</p>
        <form onSubmit={(e) => void handle(e)}>
          {mode === 'signup' && <label>Full name<input autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" /></label>}
          <label>Email address<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
          {mode !== 'reset' && <label>Password<div className="password-field"><input type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button></div></label>}
          {mode === 'signup' && <label>Confirm password<input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Enter your password again" minLength={8} /></label>}
          {mode === 'signup' && <label className="consent-row"><input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} />I agree to the Terms and Privacy Notice.</label>}
          {mode !== 'reset' && <label className="consent-row remember-row"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Remember me on this device</label>}
          {error && <div className="inline-error">{error}</div>}{notice && <div className="inline-success">{notice}</div>}
          <button className="button button-primary auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'} <ArrowRight size={15} /></button>
        </form>
        {mode !== 'signup' && mode !== 'reset' && <button className="auth-link forgot-link" onClick={() => { setMode('reset'); setError(''); setNotice('') }}>Forgot password?</button>}
        {mode === 'reset' && <button className="auth-link forgot-link" onClick={() => switchMode('login')}>Back to sign in</button>}
        {mode !== 'reset' && <div className="auth-switch">{mode === 'signup' ? 'Already have an account?' : 'New to Study AI?'} <button onClick={() => switchMode(mode === 'signup' ? 'login' : 'signup')}>{mode === 'signup' ? 'Sign in' : 'Create account'}</button></div>}
        {auth && mode !== 'reset' && <button className="google-button" onClick={() => void continueWithGoogle()} disabled={busy}><span>G</span> Continue with Google</button>}
        {mode === 'signup' && <small className="verification-note">We’ll send an email verification link after account creation.</small>}
      </section>
    </motion.div>
  </motion.div>}</AnimatePresence>
}

export default function AppRoot() {
  return <BrowserRouter><App /></BrowserRouter>
}
