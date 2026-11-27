import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js/lib/common';
import { Check, Copy } from 'lucide-react';
import { sanitizeExternalUrl } from '../utils/exportUtils.ts';

interface SafeMarkdownProps {
  markdown: string;
  onHighlightText?: (quote: string, section?: string) => void;
}

export interface TocHeading {
  level: number;
  text: string;
  id: string;
}

export function extractMarkdownToc(markdown: string): TocHeading[] {
  const lines = markdown.split('\n');
  const headings: TocHeading[] = [];
  let inFence = false;
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (match) {
      const text = match[2].replace(/[`*_[\]]/g, '').trim();
      const id = text
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-');
      if (text && id) {
        headings.push({ level: match[1].length, text, id });
      }
    }
  }
  return headings;
}

export function extractInstallCommands(markdown: string): string {
  const blocks: string[] = [];
  const regex = /```(?:bash|sh|shell|zsh|console)?\n([\s\S]*?)```/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(markdown)) !== null) {
    const code = m[1].trim();
    if (/(npm |pnpm |yarn |bun |pip |pip3 |uv |cargo |go |docker |brew |git clone|curl )/i.test(code)) {
      blocks.push(code);
    }
  }
  return blocks.slice(0, 6).join('\n\n');
}

function slugify(children: React.ReactNode): string {
  const text = React.Children.toArray(children)
    .map((c) => (typeof c === 'string' ? c : ''))
    .join('');
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function renderHljsTokensToReact(highlightedHtml: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(<span class="([^"]*)">|<\/span>)/g;
  const classStack: string[] = [];
  let lastIndex = 0;
  let keyCounter = 0;

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(highlightedHtml)) !== null) {
    if (match.index > lastIndex) {
      const text = decodeHtmlEntities(highlightedHtml.slice(lastIndex, match.index));
      const activeClass = classStack[classStack.length - 1];
      if (activeClass) {
        nodes.push(
          <span key={`t-${keyCounter++}`} className={activeClass}>
            {text}
          </span>
        );
      } else {
        nodes.push(text);
      }
    }

    if (match[1] === '</span>') {
      classStack.pop();
    } else {
      classStack.push(match[2] || '');
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < highlightedHtml.length) {
    nodes.push(decodeHtmlEntities(highlightedHtml.slice(lastIndex)));
  }

  return nodes;
}

function CodeBlockPre({ children }: { children: React.ReactNode }) {
  const childArray = React.Children.toArray(children);
  const codeElement = childArray[0] as React.ReactElement<{
    className?: string;
    children?: React.ReactNode;
  }> | null;

  const className = codeElement?.props?.className ?? '';
  const langMatch = /language-([a-z0-9_+-]+)/i.exec(className);
  const lang = langMatch?.[1] ?? '';

  const rawText = React.Children.toArray(codeElement?.props?.children ?? children)
    .map((c) => (typeof c === 'string' ? c : ''))
    .join('')
    .replace(/\n$/, '');

  return <HighlightedCode code={rawText} language={lang} />;
}

export function HighlightedCode({
  code,
  language = '',
  maxHeightClass = '',
}: {
  code: string;
  language?: string;
  maxHeightClass?: string;
}) {
  const [copied, setCopied] = useState(false);

  let renderedCode: React.ReactNode = code;
  try {
    if (language && hljs.getLanguage(language)) {
      const res = hljs.highlight(code, { language, ignoreIllegals: true });
      renderedCode = renderHljsTokensToReact(res.value);
    } else if (code.length > 0 && code.length < 40000) {
      const res = hljs.highlightAuto(code);
      renderedCode = renderHljsTokensToReact(res.value);
    }
  } catch {
    renderedCode = code;
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#F2EFE9] dark:bg-[#161412] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#1C1A18] text-[11px] font-mono text-[#78716C] dark:text-[#A8A29E]">
        <span>{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-[#1C1917] dark:hover:text-[#F5F2EB] transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-[#15803D] dark:text-[#34D399]" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className={`p-4 overflow-x-auto ${maxHeightClass}`}>
        <code className="font-mono text-xs leading-relaxed block">{renderedCode}</code>
      </pre>
    </div>
  );
}

export function SafeMarkdown({ markdown, onHighlightText }: SafeMarkdownProps) {
  return (
    <div className="prose-editorial text-[15px] leading-[1.7] text-[#1C1917] dark:text-[#F5F2EB] space-y-4 max-w-[72ch]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => sanitizeExternalUrl(url) ?? '#'}
        components={{
          h1: ({ children }) => (
            <h1
              id={slugify(children)}
              className="font-editorial text-2xl font-semibold mt-6 mb-3 pb-2 border-b border-[#E5E0D8] dark:border-[#2E2A26]"
            >
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 id={slugify(children)} className="font-editorial text-xl font-semibold mt-6 mb-2.5 pt-2">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 id={slugify(children)} className="text-base font-semibold mt-4 mb-2">
              {children}
            </h3>
          ),
          p: ({ children }) => {
            const plain = React.Children.toArray(children)
              .map((c) => (typeof c === 'string' ? c : ''))
              .join('')
              .trim();
            return (
              <div className="group relative">
                <p className="text-[#1C1917]/90 dark:text-[#F5F2EB]/90">{children}</p>
                {onHighlightText && plain.length > 24 && (
                  <button
                    type="button"
                    onClick={() => onHighlightText(plain.slice(0, 280))}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 mt-1 text-[11px] font-medium text-[#B45309] dark:text-[#F59E0B] hover:underline transition-opacity"
                  >
                    + Save highlight &amp; annotate
                  </button>
                )}
              </div>
            );
          },
          a: ({ href, children }) => {
            const safe = sanitizeExternalUrl(href);
            if (!safe) return <span className="underline decoration-dotted">{children}</span>;
            return (
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#B45309] dark:text-[#F59E0B] underline underline-offset-2 hover:opacity-80"
              >
                {children}
              </a>
            );
          },
          code: ({ className, children }) => {
            const isBlock = Boolean(className);
            if (!isBlock) {
              return (
                <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-[#F2EFE9] dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB]">
                  {children}
                </code>
              );
            }
            return (
              <code className={`font-mono text-xs leading-relaxed block overflow-x-auto ${className ?? ''}`}>
                {children}
              </code>
            );
          },
          pre: ({ children }) => <CodeBlockPre>{children}</CodeBlockPre>,
          ul: ({ children }) => <ul className="list-disc pl-6 space-y-1.5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-6 space-y-1.5">{children}</ol>,
          blockquote: ({ children }) => (
            <blockquote className="py-2 px-4 my-3 border-y border-[#E5E0D8] dark:border-[#2E2A26] font-editorial italic text-[#57534E] dark:text-[#A8A29E]">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-4 border border-[#E5E0D8] dark:border-[#2E2A26] rounded-lg">
              <table className="w-full text-left text-xs border-collapse">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 bg-[#F2EFE9] dark:bg-[#24211E] font-semibold border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 border-b border-[#E5E0D8] dark:border-[#2E2A26]">{children}</td>
          ),
          img: ({ src, alt }) => {
            const safeSrc = sanitizeExternalUrl(src);
            if (!safeSrc) return null;
            return (
              <img
                src={safeSrc}
                alt={alt || ''}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[380px] rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] my-3 object-contain bg-[#FAF8F4] dark:bg-[#121110]"
              />
            );
          },
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
