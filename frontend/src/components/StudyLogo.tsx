import { useId } from 'react'

export function StudyLogo({ className = '' }: { className?: string }) {
  const gradientId = `studyai-gradient-${useId().replace(/:/g, '')}`
  return (
    <span className={`study-logo-mark ${className}`} aria-hidden="true">
      <svg className="study-logo-art" viewBox="0 0 48 48" fill="none">
        <defs>
          <linearGradient id={gradientId} x1="7" y1="8" x2="41" y2="39" gradientUnits="userSpaceOnUse">
            <stop stopColor="#67E8F9" />
            <stop offset="0.5" stopColor="#38BDF8" />
            <stop offset="1" stopColor="#4F7DFF" />
          </linearGradient>
        </defs>
        <path className="study-logo-book" d="M7.5 25.5c5.3-2.5 10.7-2 16.5 1v13c-5.8-3-11.2-3.5-16.5-1v-13Z" stroke={`url(#${gradientId})`} strokeWidth="2.4" strokeLinejoin="round" />
        <path className="study-logo-book" d="M40.5 25.5c-5.3-2.5-10.7-2-16.5 1v13c5.8-3 11.2-3.5 16.5-1v-13Z" stroke={`url(#${gradientId})`} strokeWidth="2.4" strokeLinejoin="round" />
        <path className="study-logo-brain" d="M24 13.1c-1.6-2-4.8-2.3-6.8-.5-2.1 1.8-2.2 5-.4 7.1-2.5 1.5-3.3 4.7-1.7 7.1 1.1 1.7 3.2 2.5 5.2 2.1 1.2 1.9 3.5 2.8 5.7 2.1" stroke={`url(#${gradientId})`} strokeWidth="2.4" strokeLinecap="round" />
        <path className="study-logo-brain" d="M24 13.1c1.6-2 4.8-2.3 6.8-.5 2.1 1.8 2.2 5 .4 7.1 2.5 1.5 3.3 4.7 1.7 7.1-1.1 1.7-3.2 2.5-5.2 2.1-1.2 1.9-3.5 2.8-5.7 2.1M24 13.1v18" stroke={`url(#${gradientId})`} strokeWidth="2.4" strokeLinecap="round" />
        <path className="study-logo-spark" d="m36.5 7 .9 2.5 2.6.9-2.6.9-.9 2.5-.9-2.5-2.6-.9 2.6-.9.9-2.5Z" fill="#A5F3FC" />
      </svg>
    </span>
  )
}
