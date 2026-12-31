"use client";

import { type InputHTMLAttributes, type KeyboardEvent, type Ref } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
  className?: string; // the box around it
  inputClassName?: string;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  autoFocus?: boolean;
  ref?: Ref<HTMLInputElement>;
  /** Anything else for the input, such as its role when a list hangs below it. */
  inputProps?: InputHTMLAttributes<HTMLInputElement>;
}

/** The search box used on every page. Esc or the cross empties it. */
export function SearchInput({ value, onChange, placeholder, label, className, inputClassName, onKeyDown, autoFocus, ref, inputProps }: SearchInputProps) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            // Inside a panel, the first Esc empties the box instead of closing the panel.
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            onChange("");
            return;
          }
          onKeyDown?.(e);
        }}
        placeholder={placeholder}
        aria-label={label ?? placeholder.replace(/…$/, "")}
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        autoFocus={autoFocus}
        {...inputProps}
        className={cn(
          "h-9 w-full rounded-lg border border-input bg-muted/40 pl-9 pr-9 text-sm outline-none placeholder:text-muted-foreground focus:border-brand focus:bg-background",
          inputClassName
        )}
      />
      {value && (
        <button
          type="button"
          onClick={(e) => {
            onChange("");
            e.currentTarget.parentElement?.querySelector("input")?.focus();
          }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Clear search"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

/** Shown above results that are only spelt like what was typed. */
export function CloseNote({ show, query, className }: { show: boolean; query: string; className?: string }) {
  if (!show) return null;
  return (
    <p className={cn("text-sm text-muted-foreground", className)} role="status">
      Nothing matches “{query.trim()}” exactly. Showing the closest spelling.
    </p>
  );
}

/** What an empty table says, with a way out. */
export function NoMatches({ query, what, onClear, onSearchAll }: { query: string; what: string; onClear: () => void; onSearchAll?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
      <p>{query.trim() ? `No ${what} match “${query.trim()}”.` : `No ${what} match these filters.`}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="outline" size="sm" onClick={onClear}>{query.trim() ? "Clear search" : "Clear filters"}</Button>
        {query.trim() && onSearchAll && (
          <Button variant="outline" size="sm" onClick={onSearchAll}>Search the whole shop</Button>
        )}
      </div>
    </div>
  );
}
