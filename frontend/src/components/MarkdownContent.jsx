import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

function HighlightTokens({ text, onHashtagClick }) {
  if (typeof text !== 'string') return text;
  const parts = text.split(/(#[A-Za-z0-9_]{2,40}|@[A-Za-z0-9_.-]{2,40})/g);
  return parts.map((part, idx) => {
    if (part.startsWith('#') && part.length > 2) {
      const tag = part.slice(1).toLowerCase();
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onHashtagClick && onHashtagClick(tag)}
          className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60 text-xs font-medium transition-colors"
        >
          {part}
        </button>
      );
    }
    if (part.startsWith('@') && part.length > 2) {
      return (
        <span
          key={idx}
          className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 text-xs font-medium"
        >
          {part}
        </span>
      );
    }
    return part;
  });
}

function decorateChildren(children, onHashtagClick) {
  return React.Children.map(children, (child) => {
    if (typeof child === 'string') {
      return <HighlightTokens text={child} onHashtagClick={onHashtagClick} />;
    }
    return child;
  });
}

export default function MarkdownContent({ content, onHashtagClick }) {
  return (
    <div className="markdown-body text-sm text-slate-800 dark:text-slate-200 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p>{decorateChildren(children, onHashtagClick)}</p>,
          li: ({ children }) => <li>{decorateChildren(children, onHashtagClick)}</li>,
          strong: ({ children }) => <strong>{decorateChildren(children, onHashtagClick)}</strong>,
          em: ({ children }) => <em>{decorateChildren(children, onHashtagClick)}</em>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {content || ''}
      </ReactMarkdown>
    </div>
  );
}
