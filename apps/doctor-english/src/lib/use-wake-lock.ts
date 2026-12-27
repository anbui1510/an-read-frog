import { useEffect } from "react"

/** Keeps the screen on while talking: a locked iPhone cuts the microphone and the connection. */
export function useWakeLock(isActive: boolean) {
  useEffect(() => {
    if (!isActive || !("wakeLock" in navigator)) return undefined
    let lock: WakeLockSentinel | null = null
    let isDone = false
    const request = async () => {
      if (document.visibilityState !== "visible") return
      try {
        lock = await navigator.wakeLock.request("screen")
        if (isDone) await lock.release()
      } catch {
        // Refused on low battery. The conversation still works.
      }
    }
    void request()
    // The system drops the lock whenever the app leaves the screen.
    document.addEventListener("visibilitychange", request)
    return () => {
      isDone = true
      document.removeEventListener("visibilitychange", request)
      void lock?.release()
    }
  }, [isActive])
}
