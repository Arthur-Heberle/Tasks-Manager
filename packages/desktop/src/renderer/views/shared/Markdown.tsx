import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { t } from '../../app/strings.js';

/** Rendered markdown. Raw HTML is never rendered; links open in the default browser. */
export function MarkdownView({ source, className }: { source: string; className?: string }) {
  return (
    <div className={`md${className ? ` ${className}` : ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}

/** Textarea with a live preview next to it. Ctrl+Enter saves, Esc cancels. */
export function MarkdownEditor({
  initial,
  onSave,
  onCancel,
  label,
  placeholder,
}: {
  initial: string;
  onSave: (value: string) => void;
  onCancel: () => void;
  label: string;
  placeholder?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <div className="md-editor">
      <div className="md-editor__panes">
        <textarea
          className="md-editor__input"
          aria-label={label}
          value={value}
          placeholder={placeholder}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.ctrlKey) {
              e.preventDefault();
              onSave(value);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              onCancel();
            }
          }}
        />
        <div className="md-editor__preview" aria-label={t.drawer.preview}>
          {value.trim() ? <MarkdownView source={value} /> : <p className="muted">{t.drawer.preview}</p>}
        </div>
      </div>
      <div className="md-editor__actions">
        <button className="btn" onClick={onCancel}>
          {t.drawer.cancel}
        </button>
        <button className="btn btn--primary" onClick={() => onSave(value)}>
          {t.drawer.save}
        </button>
      </div>
    </div>
  );
}
