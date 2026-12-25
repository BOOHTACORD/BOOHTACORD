import { AdminDirectoryError } from '../../identity/admin_directory_client'
import { AdminResponseError, adminRequestFeedback } from '../admin_request_feedback'

// The members directory error mapping extracted from the owner leaf: the save packet needed the
// owner file back under its 120-line ratchet, and this mapping is a leaf responsibility with its
// own pinned contract. The strings stay exactly as the directory and the shared feedback produce.
export function adminRequestMessage(cause: unknown, fallback: string): string {
  if (cause instanceof AdminDirectoryError && (cause.status === 401 || cause.status === 403)) return cause.status === 401 ? 'Сессия завершена. Войдите снова.' : 'Нет доступа к этому действию.'
  if (cause instanceof AdminDirectoryError && cause.message.startsWith('Не удалось выполнить запрос (')) return adminRequestFeedback(new AdminResponseError(cause.status)).message
  if (cause instanceof TypeError) return adminRequestFeedback(cause).message
  return cause instanceof Error ? cause.message : fallback
}