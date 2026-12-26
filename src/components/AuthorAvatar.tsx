import type { FeedbackAuthor } from '../../shared/types';
import { getInitials } from '../lib/format';

interface AuthorAvatarProps {
  author: FeedbackAuthor;
  size?: 'sm' | 'md';
}

export function AuthorAvatar({ author, size = 'md' }: AuthorAvatarProps) {
  const dim = size === 'sm' ? 'w-5 h-5 text-[10px]' : 'w-8 h-8 text-[11px]';

  if (author.avatarUrl && !author.isGuest) {
    return (
      <img
        src={author.avatarUrl}
        alt={author.displayName}
        className={`${dim} rounded-[2px] border border-border-default shrink-0 bg-canvas-subtle object-cover`}
        loading="lazy"
      />
    );
  }

  return (
    <div
      className={`${dim} rounded-[2px] border border-border-default bg-canvas-subtle text-fg-muted font-mono-code font-medium flex items-center justify-center shrink-0 select-none`}
      title={`${author.displayName} (guest)`}
    >
      {getInitials(author.displayName)}
    </div>
  );
}
