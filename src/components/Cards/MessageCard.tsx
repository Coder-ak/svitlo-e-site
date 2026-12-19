import './Cards.less';

/** Admin-provided HTML message; content is trusted (set only from the admin zone). */
export function MessageCard({ html }: { html: string }) {
  return <section class="card message-card" dangerouslySetInnerHTML={{ __html: html }} />;
}
