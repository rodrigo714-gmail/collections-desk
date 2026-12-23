import { expect, it } from 'vitest'

const docs = import.meta.glob<string>(['/*.md', '/docs/*.md', '/.github/*.md'], { query: '?raw', import: 'default', eager: true, exhaustive: true })
const files = new Set(Object.keys(import.meta.glob(['/*', '/src/**', '/tests/**', '/docs/**', '/.github/**'], { exhaustive: true })))
const exists = (path: string) => files.has(path) || [...files].some((f) => f.startsWith(`${path.replace(/\/$/, '')}/`))

it.each(Object.keys(docs))('%s only points to files that exist', (doc) => {
  const folder = doc.slice(0, doc.lastIndexOf('/') + 1)
  const links = [...docs[doc]!.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)].map((m) => new URL(m[1]!, `file://${folder}`).pathname)
  const mentioned = [...docs[doc]!.matchAll(/`((?:src|tests|docs|\.github)\/[\w./-]+)`/g)].map((m) => `/${m[1]!}`)
  expect([...links, ...mentioned].filter((path) => !exists(path))).toEqual([])
})
