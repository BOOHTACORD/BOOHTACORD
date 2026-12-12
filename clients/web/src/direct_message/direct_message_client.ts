import { tracedFetch } from '../telemetry/client_tracing'
import { apiBaseUrl } from '../config/runtime'
import { parseMentionIds } from '../conversation/mention_ids'
import type { TextMessageAttachment } from '../conversation/message_client'
import { parseDirectMessageAttachments } from './direct_message_attachment_metadata'
import { DirectMessageMessagePageFromJSON, type DirectMessageMessagePage } from './transport/models/DirectMessageMessagePage'
import type { DirectMessageMessageHistoryItem } from './transport/models/DirectMessageMessageHistoryItem'

export { loadDirectMessages, type DirectMessageListItem } from './direct_message_navigation_client'

export interface DirectMessageReplyPreview {
  id: string
  authorId: string
  body: string
  deleted: boolean
}

export interface DirectMessageHistoryItem {
  id: string
  directMessageId: string
  authorId: string
  clientMessageId: string
  body: string
  replyToId?: string
  replyPreview?: DirectMessageReplyPreview
  createdAt: string
  editedAt?: string
  revision: number
  deleted: boolean
  attachments: TextMessageAttachment[]
  mentionUserIds: string[]
}

export interface DirectMessageHistoryPage {
  messages: DirectMessageHistoryItem[]
  nextCursor?: string
}

export interface DirectMessageReadCursor {
  directMessageId: string
  messageId: string
  messageCreatedAt: string
}

export type DirectMessageRequest = (input: string, init: RequestInit) => Promise<Response>
export class DirectMessageRequestError extends Error {
  constructor(readonly status: number) { super(`Не удалось загрузить личные сообщения (${status}).`) }
}

function invalidHistory(): never { throw new Error('Сервер вернул некорректную историю личных сообщений.') }
function record(value: unknown): Record<string, unknown> | null { return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null }
function text(value: unknown): string | null { return typeof value === 'string' ? value : null }
function requiredText(value: unknown, invalid: () => never): string { const result = text(value); return result ? result : invalid() }
function body(value: unknown): string { const result = text(value); return result === null ? invalidHistory() : result }
function optionalText(value: unknown): string | undefined { if (value === undefined) return undefined; return requiredText(value, invalidHistory) }
function date(value: unknown): string { const result = requiredText(value, invalidHistory); return Number.isNaN(Date.parse(result)) ? invalidHistory() : result }
function optionalDate(value: unknown): string | undefined { return value === undefined ? undefined : date(value) }
function deleted(value: unknown): boolean { return typeof value === 'boolean' ? value : invalidHistory() }
function revision(value: unknown): number { return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : invalidHistory() }

function replyPreview(value: unknown): DirectMessageReplyPreview | undefined {
  if (value === undefined) return undefined
  const source = record(value)
  if (!source) invalidHistory()
  const previewBody = body(source.body)
  const previewDeleted = deleted(source.deleted)
  if (previewDeleted && previewBody !== '') invalidHistory()
  return { id: requiredText(source.id, invalidHistory), authorId: requiredText(source.author_id, invalidHistory), body: previewBody, deleted: previewDeleted }
}

// The generated TypeScript mappers are structural pass-throughs, so the
// contract checks below run on the raw JSON first and only validated items
// reach DirectMessageMessagePageFromJSON. Missing attachments keep the
// installed-client default of an empty array before the generated mapper.
function historyItemSource(value: unknown): Record<string, unknown> {
  const source = record(value)
  if (!source) invalidHistory()
  const messageBody = body(source.body)
  const messageDeleted = deleted(source.deleted)
  if (messageDeleted && messageBody !== '') invalidHistory()
  requiredText(source.id, invalidHistory)
  requiredText(source.direct_message_id, invalidHistory)
  requiredText(source.author_id, invalidHistory)
  requiredText(source.client_message_id, invalidHistory)
  optionalText(source.reply_to_id)
  replyPreview(source.reply_preview)
  date(source.created_at)
  optionalDate(source.edited_at)
  revision(source.revision)
  parseDirectMessageAttachments(source.attachments, messageDeleted)
  parseMentionIds(source.mention_user_ids)
  return { ...source, attachments: source.attachments ?? [] }
}

function domainHistoryItem(item: DirectMessageMessageHistoryItem): DirectMessageHistoryItem {
  const preview = item.replyPreview
  return {
    id: item.id, directMessageId: item.directMessageId, authorId: item.authorId, clientMessageId: item.clientMessageId,
    body: item.body, replyToId: item.replyToId,
    replyPreview: preview === undefined ? undefined : { id: preview.id, authorId: preview.authorId, body: preview.body, deleted: preview.deleted },
    createdAt: item.createdAt, editedAt: item.editedAt, revision: item.revision, deleted: item.deleted,
    attachments: item.attachments.map((attachment) => ({ id: attachment.id, originalName: attachment.originalName, sizeBytes: attachment.byteSize })),
    mentionUserIds: Array.from(item.mentionUserIds),
  }
}

function readCursor(value: unknown): DirectMessageReadCursor {
  const source = record(value)
  if (!source) invalidHistory()
  return {
    directMessageId: requiredText(source.direct_message_id, invalidHistory),
    messageId: requiredText(source.message_id, invalidHistory),
    messageCreatedAt: date(source.message_created_at),
  }
}

async function checked(response: Response): Promise<unknown> {
  if (response.ok) return response.json()
  throw new DirectMessageRequestError(response.status)
}

function requestInit(method: 'GET' | 'PUT', body?: unknown): RequestInit {
  return {
    method,
    credentials: 'same-origin',
    headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }
}

export async function loadDirectMessageHistory(directMessageId: string, before: string | undefined, request: DirectMessageRequest = tracedFetch, at?: string, after?: string): Promise<DirectMessageHistoryPage> {
  if (!directMessageId) invalidHistory()
  if ((before && at) || (after && (before || at))) invalidHistory()
  const query = after ? `?after=${encodeURIComponent(after)}&limit=20` : at ? `?at=${encodeURIComponent(at)}&limit=20` : before ? `?before=${encodeURIComponent(before)}` : ''
  const source = record(await checked(await request(`${apiBaseUrl}/direct-messages/${encodeURIComponent(directMessageId)}/messages${query}`, requestInit('GET'))))
  if (!source || !Array.isArray(source.messages)) invalidHistory()
  const messages = source.messages.map(historyItemSource)
  const nextCursor = optionalText(source.next_cursor)
  const page: DirectMessageMessagePage = DirectMessageMessagePageFromJSON({ messages, next_cursor: nextCursor })
  return { messages: page.messages.map(domainHistoryItem), nextCursor: page.nextCursor }
}

export async function advanceDirectMessageReadCursor(directMessageId: string, messageId: string, request: DirectMessageRequest = tracedFetch): Promise<DirectMessageReadCursor> {
  if (!directMessageId || !messageId) invalidHistory()
  const response = await request(`${apiBaseUrl}/direct-messages/${encodeURIComponent(directMessageId)}/read-cursor`, requestInit('PUT', { message_id: messageId }))
  return readCursor(await checked(response))
}
