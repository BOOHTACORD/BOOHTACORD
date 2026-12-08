import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

import { loadDirectMessageHistory } from './direct_message_client'

interface ReplyPreviewSource { id: string; author_id: string; body: string; deleted: boolean }
interface AttachmentSource { id: string; original_name: string; byte_size: number }
interface ItemSource {
  id: string
  direct_message_id: string
  author_id: string
  client_message_id: string
  body?: string
  reply_to_id?: string
  reply_preview?: ReplyPreviewSource
  created_at?: string
  edited_at?: string
  revision: number
  deleted: boolean
  attachments?: AttachmentSource[]
  mention_user_ids?: string[]
}
interface PageSource { messages: ItemSource[]; next_cursor?: unknown }
interface CorpusCase { name: string; schema: string; payload: PageSource; expect: { web: string; flutter: string } }

const corpus = JSON.parse(
  readFileSync(new URL('../../../../contracts/direct-message-history.fixtures.json', import.meta.url), 'utf8'),
) as { cases: CorpusCase[] }

describe('direct-message history corpus', () => {
  for (const testCase of corpus.cases) {
    it(`${testCase.name} is ${testCase.expect.web} by the web parser`, async () => {
      const request = vi.fn().mockResolvedValue(new Response(JSON.stringify(testCase.payload)))
      if (testCase.expect.web === 'reject') {
        await expect(loadDirectMessageHistory('dm-1', undefined, request)).rejects.toThrow(/некоррект/)
        return
      }
      const page = await loadDirectMessageHistory('dm-1', undefined, request)
      expect(page.messages).toHaveLength(testCase.payload.messages.length)
      testCase.payload.messages.forEach((source, index) => {
        const normalized = page.messages[index]
        expect(normalized).toMatchObject({
          id: source.id,
          directMessageId: source.direct_message_id,
          authorId: source.author_id,
          clientMessageId: source.client_message_id,
          body: source.body ?? '',
          revision: source.revision,
          deleted: source.deleted,
          ...(source.reply_to_id === undefined ? {} : { replyToId: source.reply_to_id }),
          ...(source.edited_at === undefined ? {} : { editedAt: source.edited_at }),
          ...(source.reply_preview === undefined ? {} : {
            replyPreview: {
              id: source.reply_preview.id,
              authorId: source.reply_preview.author_id,
              body: source.reply_preview.body,
              deleted: source.reply_preview.deleted,
            },
          }),
          attachments: (source.attachments ?? []).map((attachment) => ({
            id: attachment.id,
            originalName: attachment.original_name,
            sizeBytes: attachment.byte_size,
          })),
          mentionUserIds: source.mention_user_ids ?? [],
        })
        expect(normalized?.createdAt).toBe(source.created_at)
      })
      expect(page.nextCursor).toBe(testCase.payload.next_cursor as string | undefined)
    })
  }
})
