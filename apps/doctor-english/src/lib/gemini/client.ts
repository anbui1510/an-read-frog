import type { GoogleGenAI, Part } from "@google/genai"
import { z } from "../zod.ts"

export async function createGeminiClient(apiKey: string): Promise<GoogleGenAI> {
  // Loaded on first use: the app opens before the SDK is needed.
  const { GoogleGenAI: Client } = await import("@google/genai")
  // The SDK defaults to v1, which has neither the Live API nor a choice of voice.
  return new Client({ apiKey, httpOptions: { apiVersion: "v1beta" } })
}

/** Asks for JSON and checks its shape. Tries once more, since a retry often fixes a bad shape. */
export async function generateJson<Schema extends z.ZodType>(options: {
  client: GoogleGenAI
  model: string
  schema: Schema
  system: string
  parts: Part[]
  signal?: AbortSignal
}): Promise<z.output<Schema>> {
  const { $schema: _, ...responseJsonSchema } = z.toJSONSchema(options.schema)
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await options.client.models.generateContent({
      model: options.model,
      contents: [{ role: "user", parts: options.parts }],
      config: {
        systemInstruction: options.system,
        responseMimeType: "application/json",
        responseJsonSchema,
        abortSignal: options.signal,
      },
    })
    try {
      return options.schema.parse(JSON.parse(response.text ?? ""))
    } catch (error) {
      lastError = error
    }
  }
  throw new GeminiFormatError({ cause: lastError })
}

export class GeminiFormatError extends Error {
  constructor(options?: ErrorOptions) {
    super("Gemini returned an answer in the wrong shape", options)
    this.name = "GeminiFormatError"
  }
}

export function isQuotaError(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status
  const text = error instanceof Error ? error.message : String(error)
  return status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(text)
}

/** Says what went wrong and what to do next, from an SDK error or a closed connection. */
export function describeGeminiError(error: unknown): string {
  if (error instanceof GeminiFormatError) {
    return "Gemini trả lời sai định dạng hai lần liền. Thử lại, hoặc chọn mô hình khác trong Cài đặt."
  }
  if ("onLine" in navigator && !navigator.onLine) {
    return "Máy đang không có mạng. Nối mạng rồi thử lại."
  }
  const status = (error as { status?: number } | null)?.status
  const text = error instanceof Error ? error.message : String(error)
  if (/API[_ ]key[_ ](?:not valid|invalid|expired)|API_KEY_INVALID|API key expired/i.test(text)) {
    return "API key không đúng hoặc đã hết hạn. Kiểm tra lại key trong Cài đặt."
  }
  if (isQuotaError(error)) {
    return "Tài khoản Gemini đã hết lượt dùng hoặc chạm giới hạn chi tiêu. Đợi một lúc, hoặc kiểm tra hạn mức trong Google AI Studio."
  }
  if (status === 403 || /PERMISSION_DENIED|unregistered callers/i.test(text)) {
    return "Key này không được phép dùng Gemini API. Kiểm tra giới hạn của key trong Google AI Studio."
  }
  if (status === 404 || /not found|not supported for/i.test(text)) {
    return "Mô hình đã chọn không còn dùng được. Vào Cài đặt, bấm Kiểm tra key để lấy lại danh sách mô hình."
  }
  if ((status !== undefined && status >= 500) || /UNAVAILABLE|overloaded|INTERNAL/i.test(text)) {
    return "Gemini đang quá tải. Đợi một phút rồi thử lại."
  }
  if (/failed to fetch|load failed|network|WebSocket error|Abnormal closure/i.test(text)) {
    return "Không nối được tới Gemini. Kiểm tra mạng rồi thử lại."
  }
  return `Gemini báo lỗi: ${(readApiMessage(text) ?? text).slice(0, 200)}`
}

/** The SDK's error message is the whole JSON answer. Only one line of it is for people. */
function readApiMessage(text: string): string | null {
  const quoted = /"message":\s*("(?:[^"\\]|\\.)+")/.exec(text)?.[1]
  return quoted === undefined ? null : (JSON.parse(quoted) as string)
}
