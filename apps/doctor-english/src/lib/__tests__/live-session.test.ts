import type { LiveConnect, LiveConnectArgs, LiveLink } from "../gemini/live-link.ts"
import type { RolePlay } from "../lesson/practice.ts"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readLiveMessage } from "../gemini/live-link.ts"
import { LiveConversation } from "../gemini/live-session.ts"
import { STAGE_DIRECTIONS } from "../gemini/role-play-prompt.ts"

const ROLE_PLAY: RolePlay = {
  title: "Demo",
  scenario: {
    setting: "On the ward",
    settingVi: "Tại buồng bệnh",
    partnerRole: "Father of a 4-year-old boy",
    partnerRoleVi: "Cha của bé 4 tuổi",
    learnerRole: "Paediatrician",
    learnerRoleVi: "Bác sĩ Nhi",
    openingLine: "Doctor, is he okay?",
    steps: [
      { en: "Reassure the father", vi: "Trấn an" },
      { en: "Explain the plan", vi: "Giải thích" },
    ],
  },
  phrases: [],
  facts: [{ claim: "Some pain is expected on day 1", claimVi: "", quote: "" }],
  source: null,
  lessonId: null,
}

const createLink = () => ({
  sendAudio: vi.fn<LiveLink["sendAudio"]>(),
  endAudio: vi.fn<LiveLink["endAudio"]>(),
  sendText: vi.fn<LiveLink["sendText"]>(),
  close: vi.fn<LiveLink["close"]>(),
})

class FakePlayer {
  isPlaying = false
  onStart: ((at: number) => void) | null = null
  onIdle: ((at: number) => void) | null = null
  enqueue() {
    if (!this.isPlaying) {
      this.isPlaying = true
      this.onStart?.(performance.now())
    }
    return performance.now()
  }
  stop() {
    if (this.isPlaying) this.finishPlaying()
  }
  finishPlaying() {
    this.isPlaying = false
    this.onIdle?.(performance.now())
  }
}

function setUp({ canInterrupt = false, failures = 0 } = {}) {
  const connections: (LiveConnectArgs & { link: ReturnType<typeof createLink> })[] = []
  let failuresLeft = 0
  const connect: LiveConnect = async (args) => {
    if (failuresLeft > 0) {
      failuresLeft--
      throw new Error("Live connection closed before setup completed")
    }
    const link = createLink()
    connections.push({ ...args, link })
    if (connections.length === 1) failuresLeft = failures
    return link
  }
  const player = new FakePlayer()
  const conversation = new LiveConversation({
    connect,
    player,
    rolePlay: ROLE_PLAY,
    level: "A2",
    durationMs: 300_000,
    canInterrupt,
  })
  /** Feeds the microphone for a while, letting the clock run with it. */
  const speak = async (level: number, ms: number) => {
    for (let elapsed = 0; elapsed < ms; elapsed += 40) {
      conversation.pushFrame({
        samples: new Float32Array(640).fill(level),
        level,
        at: performance.now(),
      })
      await vi.advanceTimersByTimeAsync(40)
    }
  }
  const speech = { type: "speech", pcm: new Int16Array(10), sampleRate: 24_000 } as const
  return { conversation, connections, player, speak, speech }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
  vi.advanceTimersByTime(1000)
})
afterEach(() => {
  vi.useRealTimers()
})

describe("LiveConversation", () => {
  it("opens the scene, takes turns and measures the learner's wait", async () => {
    const { conversation, connections, player, speak, speech } = setUp()
    await conversation.start()
    const [{ link, onEvent, system }] = connections as [(typeof connections)[number]]
    expect(link.sendText).toHaveBeenCalledWith(STAGE_DIRECTIONS.open("Doctor, is he okay?"))
    expect(system).toContain("Some pain is expected on day 1")

    onEvent({ type: "partner-text", text: "Doctor, is" })
    onEvent(speech)
    onEvent({ type: "partner-text", text: " he okay?" })
    onEvent({ type: "turn-complete" })
    expect(conversation.getState().speaking?.who).toBe("them")
    await vi.advanceTimersByTimeAsync(2000)
    player.finishPlaying()
    expect(conversation.getState().yourTurnSinceMs).toBe(2000)

    await speak(0.002, 1600)
    await speak(0.1, 2000)
    expect(conversation.getState()).toMatchObject({
      speaking: { who: "you" },
      yourTurnSinceMs: null,
    })
    onEvent({ type: "learner-text", text: "He is fine." })
    await speak(0.002, 1000)
    expect(conversation.getState().segments).toEqual([
      { who: "them", startMs: 0, endMs: 2000 },
      { who: "you", startMs: 3600, endMs: 5600 },
    ])
    expect(conversation.getState().transcript.map((turn) => [turn.who, turn.text])).toEqual([
      ["them", "Doctor, is he okay?"],
      ["you", "He is fine."],
    ])
  })

  it("puts words that are transcribed late before the reply to them", async () => {
    const { conversation, connections } = setUp()
    await conversation.start()
    const { onEvent } = connections[0]!
    onEvent({ type: "partner-text", text: "Thank you" })
    onEvent({ type: "learner-text", text: "He can eat" })
    onEvent({ type: "learner-text", text: " today." })
    onEvent({ type: "partner-text", text: ", doctor." })
    onEvent({ type: "turn-complete" })
    expect(conversation.getState().transcript.map((turn) => turn.text)).toEqual([
      "He can eat today.",
      "Thank you, doctor.",
    ])
  })

  it("sends silence while the partner talks, unless the learner may interrupt", async () => {
    for (const canInterrupt of [false, true]) {
      const { conversation, connections, speak, speech } = setUp({ canInterrupt })
      await conversation.start()
      connections[0]!.onEvent(speech)
      await speak(0.1, 40)
      const sent = connections[0]!.link.sendAudio.mock.calls[0]![0]
      expect(sent.length).toBe(640)
      expect(sent.some((sample) => sample !== 0)).toBe(canInterrupt)
      conversation.stop()
    }
  })

  it("stops the clock while help is open", async () => {
    const { conversation, connections, player, speak, speech } = setUp()
    await conversation.start()
    const { link, onEvent } = connections[0]!
    onEvent(speech)
    onEvent({ type: "turn-complete" })
    player.finishPlaying()
    conversation.setPaused(true)
    expect(link.endAudio).toHaveBeenCalled()
    await speak(0.1, 400)
    expect(link.sendAudio).not.toHaveBeenCalled()
    conversation.setPaused(false)
    await speak(0.002, 200)
    await speak(0.1, 400)
    await speak(0.002, 1000)
    expect(conversation.getState().segments.at(-1)).toMatchObject({ who: "you", afterHelp: true })
  })

  it("comes back after a dropped connection with the session handle", async () => {
    const { conversation, connections } = setUp()
    await conversation.start()
    connections[0]!.onEvent({ type: "resume-handle", handle: "h1" })
    connections[0]!.onClose("")
    await vi.advanceTimersByTimeAsync(0)
    expect(connections[1]!.resumeHandle).toBe("h1")
    expect(connections[1]!.link.sendText).toHaveBeenCalledWith(STAGE_DIRECTIONS.resume)
    expect(conversation.getState().status).toBe("live")
    // The first connection no longer has a say.
    connections[0]!.onEvent({ type: "partner-text", text: "ghost" })
    expect(conversation.getState().transcript).toEqual([])
  })

  it("carries the transcript over when the handle is refused", async () => {
    const { conversation, connections } = setUp({ failures: 1 })
    await conversation.start()
    connections[0]!.onEvent({ type: "resume-handle", handle: "h1" })
    connections[0]!.onEvent({ type: "partner-text", text: "Can he go home?" })
    connections[0]!.onClose("")
    await vi.advanceTimersByTimeAsync(0)
    expect(connections[1]!.resumeHandle).toBeUndefined()
    expect(connections[1]!.system).toContain("You: Can he go home?")
  })

  it("reports the failure once it cannot reconnect", async () => {
    const { conversation, connections } = setUp({ failures: 9 })
    await conversation.start()
    connections[0]!.onClose("")
    await vi.advanceTimersByTimeAsync(0)
    expect(conversation.getState()).toMatchObject({ status: "failed", error: expect.any(Error) })
  })

  it("goes on with a new player after the phone was locked", async () => {
    const { conversation, connections, player, speech } = setUp()
    await conversation.start()
    const { onEvent } = connections[0]!
    onEvent(speech)
    const next = new FakePlayer()
    conversation.switchPlayer(next)
    expect(player).toMatchObject({ isPlaying: false, onIdle: null })
    onEvent(speech)
    onEvent({ type: "turn-complete" })
    expect(conversation.getState().speaking?.who).toBe("them")
    next.finishPlaying()
    expect(conversation.getState().yourTurnSinceMs).not.toBeNull()
  })

  it("asks for an ending, then waits for the line being said to finish", async () => {
    const { conversation, connections, player, speech } = setUp()
    await conversation.start()
    const { link, onEvent } = connections[0]!
    await vi.advanceTimersByTimeAsync(270_000)
    expect(link.sendText).toHaveBeenCalledWith(STAGE_DIRECTIONS.wrapUp)
    onEvent(speech)
    onEvent({ type: "turn-complete" })
    await vi.advanceTimersByTimeAsync(31_000)
    expect(conversation.getState().status).toBe("live")
    player.finishPlaying()
    expect(conversation.getState().status).toBe("ended")
    expect(link.close).toHaveBeenCalled()
  })
})

it("reads audio, transcripts and signals out of a server message", () => {
  const events = readLiveMessage({
    serverContent: {
      inputTranscription: { text: " <noise> Hello" },
      modelTurn: {
        parts: [{ inlineData: { data: "AAABAA==", mimeType: "audio/pcm;rate=24000" } }],
      },
      outputTranscription: { text: "Hi" },
      turnComplete: true,
    },
    sessionResumptionUpdate: { resumable: true, newHandle: "h" },
    goAway: { timeLeft: "10s" },
  })
  expect(events).toEqual([
    { type: "learner-text", text: "  Hello" },
    { type: "speech", pcm: Int16Array.from([0, 1]), sampleRate: 24_000 },
    { type: "partner-text", text: "Hi" },
    { type: "turn-complete" },
    { type: "resume-handle", handle: "h" },
    { type: "going-away" },
  ])
})
