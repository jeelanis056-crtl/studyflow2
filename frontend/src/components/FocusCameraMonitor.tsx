import { useEffect, useRef, useState } from 'react'
import type { FaceLandmarker as FaceLandmarkerInstance, FaceLandmarkerResult } from '@mediapipe/tasks-vision'

type CameraAlert = 'away' | 'eyes-closed'

export function FocusCameraMonitor({
  active,
  awayAfterSeconds,
  eyesClosedAfterSeconds,
  onAlert,
}: {
  active: boolean
  awayAfterSeconds: number
  eyesClosedAfterSeconds: number
  onAlert: (alert: CameraAlert) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState('Camera monitoring starts when the focus timer runs.')

  useEffect(() => {
    if (!active) return

    let cancelled = false
    let stream: MediaStream | null = null
    let landmarker: FaceLandmarkerInstance | null = null
    let scanTimer = 0
    let lastVideoTime = -1
    let awaySince: number | null = null
    let lastAwayBuzzAt: number | null = null
    let eyesClosedSince: number | null = null
    let awayAlerted = false
    let eyesClosedAlerted = false

    const stopStream = () => {
      stream?.getTracks().forEach((track) => track.stop())
      stream = null
      if (videoRef.current) videoRef.current.srcObject = null
    }

    const start = async () => {
      await Promise.resolve()
      if (cancelled) return
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access is unavailable in this browser.')
        }
        setStatus('Waiting for camera permission…')
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 } },
          audio: false,
        })
        if (cancelled) {
          stopStream()
          return
        }
        const video = videoRef.current
        if (!video) throw new Error('Camera preview could not be initialized.')
        video.srcObject = stream
        await video.play()

        setStatus('Loading the on-device face model…')
        const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
        const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
        landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        })
        if (cancelled) {
          landmarker.close()
          landmarker = null
          return
        }
        setStatus('Camera active. Video stays on this device.')

        const scan = () => {
          if (cancelled || !landmarker) return
          if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime
            const now = Date.now()
            let result: FaceLandmarkerResult
            try {
              result = landmarker.detectForVideo(video, performance.now())
            } catch (error) {
              setStatus(error instanceof Error ? `Camera analysis stopped: ${error.message}` : 'Camera analysis stopped unexpectedly.')
              stopStream()
              landmarker.close()
              landmarker = null
              return
            }
            const faceFound = result.faceLandmarks.length > 0
            if (!faceFound) {
              eyesClosedSince = null
              eyesClosedAlerted = false
              awaySince ??= now
              if (now - awaySince >= awayAfterSeconds * 1000) {
                if (!awayAlerted) {
                  awayAlerted = true
                  setStatus('No face detected. Take a look at your study screen.')
                }
                if (lastAwayBuzzAt === null || now - lastAwayBuzzAt >= 5000) {
                  lastAwayBuzzAt = now
                  onAlert('away')
                }
              }
            } else {
              const wasAway = awayAlerted
              awaySince = null
              lastAwayBuzzAt = null
              awayAlerted = false
              if (wasAway) setStatus('Face detected again. Monitoring continues locally.')
              const categories = result.faceBlendshapes[0]?.categories ?? []
              const leftBlink = categories.find((category) => category.categoryName === 'eyeBlinkLeft')?.score ?? 0
              const rightBlink = categories.find((category) => category.categoryName === 'eyeBlinkRight')?.score ?? 0
              const eyesClosed = leftBlink > 0.65 && rightBlink > 0.65
              if (eyesClosed) {
                eyesClosedSince ??= now
                if (!eyesClosedAlerted && now - eyesClosedSince >= eyesClosedAfterSeconds * 1000) {
                  eyesClosedAlerted = true
                  setStatus('Prolonged eye closure detected. This may indicate drowsiness.')
                  onAlert('eyes-closed')
                }
              } else {
                const wasEyesClosed = eyesClosedAlerted
                eyesClosedSince = null
                eyesClosedAlerted = false
                if (wasEyesClosed) setStatus('Eyes open again. Monitoring continues locally.')
              }
            }
          }
          scanTimer = window.setTimeout(scan, 400)
        }
        scan()
      } catch (error) {
        if (!cancelled) {
          stopStream()
          setStatus(error instanceof Error ? error.message : 'Camera monitoring could not start.')
        }
      }
    }

    void start()
    return () => {
      cancelled = true
      window.clearTimeout(scanTimer)
      stopStream()
      landmarker?.close()
    }
  }, [active, awayAfterSeconds, eyesClosedAfterSeconds, onAlert])

  return (
    <div className={`focus-camera-status ${active ? 'focus-camera-active' : ''}`}>
      {active && <video ref={videoRef} autoPlay muted playsInline aria-label="Local camera preview for focus alerts" />}
      <div>
        <span role="status" aria-live="polite">{active ? status : 'Camera pauses with the focus timer.'}</span>
        {active && <small>If your face is not seen for {awayAfterSeconds} seconds, the buzzer repeats until it returns.</small>}
      </div>
    </div>
  )
}
