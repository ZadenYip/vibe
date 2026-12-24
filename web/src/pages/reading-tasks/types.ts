import type { TaskFields } from '../../services/api'

export type DraftFields = { title: string; requirements: string; content: string }

export function toDraftFields(draft: TaskFields): DraftFields {
  return {
    title: draft.title,
    requirements: draft.requirements ?? '',
    content: draft.content,
  }
}
