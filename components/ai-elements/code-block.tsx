"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CheckIcon, CopyIcon } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type HTMLAttributes,
  useContext,
  useEffect,
  useState,
} from "react";
import { type BundledLanguage, codeToHtml, type ShikiTransformer } from "shiki";

type CodeBlockProps = HTMLAttributes<HTMLDivElement> & {
  code: string;
  language: BundledLanguage;
  showLineNumbers?: boolean;
};

type CodeBlockContextType = {
  code: string;
};

const CodeBlockContext = createContext<CodeBlockContextType>({
  code: "",
});

const lineNumberTransformer: ShikiTransformer = {
  name: "line-numbers",
  line(node, line) {
    node.children.unshift({
      type: "element",
      tagName: "span",
      properties: {
        className: [
          "inline-block",
          "min-w-10",
          "mr-4",
          "text-right",
          "select-none",
          "text-muted-foreground",
        ],
      },
      children: [{ type: "text", value: String(line) }],
    });
  },
};

export async function highlightCode(
  code: string,
  language: BundledLanguage,
  showLineNumbers = false
) {
  const transformers: ShikiTransformer[] = showLineNumbers
    ? [lineNumberTransformer]
    : [];

  return await Promise.all([
    codeToHtml(code, {
      lang: language,
      theme: "one-light",
      transformers,
    }),
    codeToHtml(code, {
      lang: language,
      theme: "one-dark-pro",
      transformers,
    }),
  ]);
}

// Rustly: a highlight belongs to the exact code, language and numbering it was
// made from. While streaming, the code changes faster than Shiki answers; an
// older answer must never land after a newer one, and a highlight of older code
// is never shown in place of the current code.
export type Highlight = { key: string; light: string; dark: string };

export const highlightKey = (
  code: string,
  language: string,
  showLineNumbers: boolean
) => `${language}\u0000${showLineNumbers ? 1 : 0}\u0000${code}`;

/** The highlight to show for `key`, or null to show the plain current code. */
export const currentHighlight = (
  highlight: Highlight | null,
  key: string
): Highlight | null => (highlight?.key === key ? highlight : null);

/**
 * Applies a pending highlight unless cancelled first. Returns the cancel
 * function, for use as an effect cleanup.
 */
export function applyUnlessCancelled<T>(
  pending: Promise<T>,
  apply: (value: T) => void
): () => void {
  let cancelled = false;
  pending
    .then((value) => {
      if (!cancelled) apply(value);
    })
    // An unknown language keeps the plain fallback.
    .catch(() => {});
  return () => {
    cancelled = true;
  };
}

export const CodeBlock = ({
  code,
  language,
  showLineNumbers = false,
  className,
  children,
  ...props
}: CodeBlockProps) => {
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const key = highlightKey(code, language, showLineNumbers);
  const shown = currentHighlight(highlight, key);

  useEffect(
    () =>
      applyUnlessCancelled(
        highlightCode(code, language, showLineNumbers),
        ([light, dark]) =>
          setHighlight({
            key: highlightKey(code, language, showLineNumbers),
            light,
            dark,
          })
      ),
    [code, language, showLineNumbers]
  );

  return (
    <CodeBlockContext.Provider value={{ code }}>
      <div
        className={cn(
          "group relative w-full overflow-hidden rounded-md border bg-background text-foreground",
          className
        )}
        {...props}
      >
        <div className="relative">
          {/* Rustly: plain code until Shiki has highlighted it (and on the server). */}
          {!shown && (
            <pre className="m-0 overflow-auto p-4 font-mono text-sm">
              <code>{code}</code>
            </pre>
          )}
          <div
            className="overflow-auto dark:hidden [&>pre]:m-0 [&>pre]:bg-background! [&>pre]:p-4 [&>pre]:text-foreground! [&>pre]:text-sm [&_code]:font-mono [&_code]:text-sm"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: "this is needed."
            dangerouslySetInnerHTML={{ __html: shown?.light ?? "" }}
          />
          <div
            className="hidden overflow-auto dark:block [&>pre]:m-0 [&>pre]:bg-background! [&>pre]:p-4 [&>pre]:text-foreground! [&>pre]:text-sm [&_code]:font-mono [&_code]:text-sm"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: "this is needed."
            dangerouslySetInnerHTML={{ __html: shown?.dark ?? "" }}
          />
          {children && (
            <div className="absolute top-2 right-2 flex items-center gap-2">
              {children}
            </div>
          )}
        </div>
      </div>
    </CodeBlockContext.Provider>
  );
};

export type CodeBlockCopyButtonProps = ComponentProps<typeof Button> & {
  onCopy?: () => void;
  onError?: (error: Error) => void;
  timeout?: number;
};

export const CodeBlockCopyButton = ({
  onCopy,
  onError,
  timeout = 2000,
  children,
  className,
  ...props
}: CodeBlockCopyButtonProps) => {
  const [isCopied, setIsCopied] = useState(false);
  const { code } = useContext(CodeBlockContext);

  const copyToClipboard = async () => {
    if (typeof window === "undefined" || !navigator?.clipboard?.writeText) {
      onError?.(new Error("Clipboard API not available"));
      return;
    }

    try {
      await navigator.clipboard.writeText(code);
      setIsCopied(true);
      onCopy?.();
      setTimeout(() => setIsCopied(false), timeout);
    } catch (error) {
      onError?.(error as Error);
    }
  };

  const Icon = isCopied ? CheckIcon : CopyIcon;

  return (
    <Button
      className={cn("shrink-0", className)}
      onClick={copyToClipboard}
      size="icon"
      variant="ghost"
      {...props}
    >
      {children ?? <Icon size={14} />}
    </Button>
  );
};
