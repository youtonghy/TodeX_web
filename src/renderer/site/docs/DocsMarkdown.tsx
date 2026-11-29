import { memo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CodeBlock } from '@/components/ui/code-block';
import { baseMarkdownComponents } from '../../components/markdownComponents';

/**
 * Markdown for the docs pages. The chat renderer (components/ui/markdown)
 * keeps soft line breaks (remark-breaks) and treats its text as untrusted;
 * docs bodies are our own hard-wrapped source, so this one renders plain
 * GFM and reuses the BoardUI CodeBlock for fenced code. Prose styles live
 * under `.docs-markdown` in docs.css.
 */

const REMARK_PLUGINS = [remarkGfm];

function languageOf(className?: string): string {
  return className?.match(/language-([\w+-]+)/)?.[1] ?? 'plaintext';
}

const DEFAULT_COMPONENTS: Components = {
  ...baseMarkdownComponents,
  code({ children, className, node, ...props }) {
    const start = node?.position?.start.line;
    if (!start || start === node?.position?.end.line) return <code {...props} className="docs-inline-code">{children}</code>;
    return <CodeBlock code={String(children ?? '').replace(/\n$/, '')} language={languageOf(className)} />;
  },
  pre({ children }) {
    return <>{children}</>;
  },
};

export const DocsMarkdown = memo(function DocsMarkdown({ children, components }: { children: string; components?: Components }) {
  return (
    <div className="docs-markdown">
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={{ ...DEFAULT_COMPONENTS, ...components }}>{children}</ReactMarkdown>
    </div>
  );
});
