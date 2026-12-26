import { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({
  gfm: true,
  breaks: true,
});

interface MarkdownBodyProps {
  content: string;
  emptyText?: string;
}

export function MarkdownBody({ content, emptyText = '暂无详细描述。' }: MarkdownBodyProps) {
  const sanitizedHtml = useMemo(() => {
    if (!content || !content.trim()) return '';
    const rawHtml = marked.parse(content, { async: false }) as string;
    const clean = DOMPurify.sanitize(rawHtml, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form', 'input', 'script'],
      FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick'],
    });
    // Ensure external links open safely in a new tab
    return clean.replace(/<a\s+/g, '<a target="_blank" rel="noopener noreferrer" ');
  }, [content]);

  if (!sanitizedHtml) {
    return <p className="text-fg-muted italic text-sm">{emptyText}</p>;
  }

  return (
    <div
      className="markdown-body"
      // Sanitized strictly via DOMPurify above
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
}
