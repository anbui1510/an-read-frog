const VIETNAMESE_LETTER = /[ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/i

/** English lines can hold a Vietnamese name, so one accented word is not enough. */
export function isVietnamese(text: string): boolean {
  const words = text.split(/\s+/).filter((word) => /\p{L}/u.test(word))
  if (words.length === 0) return false
  const accented = words.filter((word) => VIETNAMESE_LETTER.test(word)).length
  return accented / words.length > 0.25
}

export function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0
}

/** Levels out markdown, quote marks, dashes and spacing before two texts are compared. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\\([[\]_!&.()*#+~-])/g, "$1")
    .replace(/[*_`#>|]/g, " ")
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—−]/g, "-")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
}
