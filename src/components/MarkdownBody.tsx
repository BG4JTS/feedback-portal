import { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({
  gfm: true,
  breaks: true,
});

let hookRegistered = false;
function ensureLinkHook() {
  if (hookRegistered) return;
  hookRegistered = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (/^(?:javascript|vbscript|data):/i.test(href.trim())) {
        node.removeAttribute('href');
      } else if (href) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }
  });
}

interface MarkdownBodyProps {
  content: string;
  emptyText?: string;
}

export function MarkdownBody({ content, emptyText = '暂无详细描述。' }: MarkdownBodyProps) {
  const sanitizedHtml = useMemo(() => {
    if (!content || !content.trim()) return '';
    ensureLinkHook();
    const rawHtml = marked.parse(content, { async: false }) as string;
    return DOMPurify.sanitize(rawHtml, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form', 'input', 'script'],
      FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick'],
    });
  }, [content]);

  if (!sanitizedHtml) {
    return <p className="text-fg-muted italic text-sm">{emptyText}</p>;
  }

  return (
    <div
      className="markdown-body"
      // Sanitized strictly via DOMPurify (with safe-link hook) above
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
}
