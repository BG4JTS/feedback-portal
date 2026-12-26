import type { FeedbackLabel } from '../../shared/types';

interface LabelPillProps {
  label: FeedbackLabel;
  isDark: boolean;
  onClick?: (labelName: string) => void;
  active?: boolean;
}

export function LabelPill({ label, onClick, active }: LabelPillProps) {
  const dotColor = `#${(label.color || '71717a').replace('#', '')}`;
  const baseClass =
    'inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] font-mono-code leading-none border whitespace-nowrap transition-colors rounded-[2px]';
  const stateClass = active
    ? 'border-border-strong bg-fg-default text-canvas-default'
    : 'border-border-default bg-canvas-elevated text-fg-muted hover:border-fg-subtle hover:text-fg-default';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick(label.name);
        }}
        title={label.description || label.name}
        className={`${baseClass} ${stateClass} cursor-pointer`}
      >
        <span
          className="w-1.5 h-1.5 shrink-0"
          style={{ backgroundColor: active ? 'currentColor' : dotColor }}
        />
        <span>{label.name}</span>
      </button>
    );
  }

  return (
    <span title={label.description || label.name} className={`${baseClass} ${stateClass}`}>
      <span className="w-1.5 h-1.5 shrink-0" style={{ backgroundColor: dotColor }} />
      <span>{label.name}</span>
    </span>
  );
}
