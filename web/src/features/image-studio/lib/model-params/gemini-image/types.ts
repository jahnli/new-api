export interface GeminiImageConfig {
  family: 'gemini-image'
  /** Studio request count; never sent as a Gemini API parameter. */
  n?: number
  size: string
  aspectRatio: string
  background: string
  thinkingLevel: string
}

export interface GeminiImageRequest {
  contents: Array<{
    role: 'user'
    parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    >
  }>
  generationConfig: {
    responseModalities: ['TEXT', 'IMAGE']
    imageConfig: {
      imageSize: string
      aspectRatio?: string
      background: string
    }
    thinkingConfig: { thinkingLevel: string }
  }
}

interface GeminiImageInlineData {
  mimeType?: string
  mime_type?: string
  data?: string
}

interface GeminiImageFileData {
  mimeType?: string
  mime_type?: string
  fileUri?: string
  file_uri?: string
}

export interface GeminiImageResponse {
  error?: { message?: string; code?: number; status?: string }
  candidates?: Array<{
    finishReason?: string
    finish_reason?: string
    finishMessage?: string
    finish_message?: string
    content?: {
      parts?: Array<{
        thought?: boolean
        text?: string
        inlineData?: GeminiImageInlineData
        inline_data?: GeminiImageInlineData
        fileData?: GeminiImageFileData
        file_data?: GeminiImageFileData
      }>
    }
  }>
  promptFeedback?: { blockReason?: string; blockReasonMessage?: string }
  prompt_feedback?: { block_reason?: string; block_reason_message?: string }
}
