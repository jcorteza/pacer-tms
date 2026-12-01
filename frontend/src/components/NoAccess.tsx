import { Message } from './Message.tsx'

/** What a page shows someone whose role gives them nothing on it. */
export function NoAccess({ title }: { title: string }) {
  return (
    <>
      <h1 className="page-title">{title}</h1>
      <Message>Nothing to see here.</Message>
    </>
  )
}
