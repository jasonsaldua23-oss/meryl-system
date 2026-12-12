"use client";

import * as React from "react";

import { cn } from "./utils";
import { useIsMobile } from "./use-mobile";

type CellElement = React.ReactElement<{ children?: React.ReactNode; colSpan?: number; onClick?: React.MouseEventHandler; mobileSummary?: React.ReactNode; }>;

function elements(children: React.ReactNode): CellElement[] {
  return React.Children.toArray(children).flatMap(child => {
    if (!React.isValidElement(child)) return [];
    const node = child as CellElement;
    return node.type === React.Fragment ? elements(node.props.children) : [node];
  });
}

function labelText(node: React.ReactNode): string {
  return React.Children.toArray(node).map(child => {
    if (typeof child === 'string' || typeof child === 'number') return String(child);
    return React.isValidElement(child) ? labelText((child.props as { children?: React.ReactNode }).children) : '';
  }).join(' ').trim();
}

function labelActions(children: React.ReactNode): React.ReactNode {
  const mapped = React.Children.map(children, child => {
    if (!React.isValidElement(child)) return child;
    const element = child as React.ReactElement<Record<string, any>>;
    const name = (element.type as { displayName?: string })?.displayName;
    const icon = elements(element.props.children).find(node => (node.type as { displayName?: string })?.displayName);
    const iconName = (icon?.type as { displayName?: string } | undefined)?.displayName;
    const iconLabels: Record<string, string> = { Eye: 'View details', Edit: 'Edit', Trash2: 'Delete', Barcode: 'Barcode label', Printer: 'Print', Download: 'Download', Mail: 'Notify customers', Send: 'Send', Settings: 'Settings', Archive: 'Archive' };
    const label = element.props.title || element.props['aria-label'] || iconLabels[iconName || ''];
    if ((element.type === 'button' || name === 'Button') && label && !labelText(element.props.children) && !element.props.asChild) {
      return React.cloneElement(element, { className: cn(element.props.className, 'mobile-record-action-button'), ...(element.props.title || element.props['aria-label'] ? {} : { 'aria-label': label }) }, element.props.children, <span>{String(label).replace(/^(Edit|Delete) .*/, '$1')}</span>);
    }
    return element.props.children ? React.cloneElement(element, {}, labelActions(element.props.children)) : element;
  });
  // Radix asChild triggers require one element, rather than an array containing it.
  return React.isValidElement(children) ? mapped?.[0] : mapped;
}

function MobileRecords({ children, label }: { children: React.ReactNode; label?: string }) {
  const sections = elements(children);
  const heads = sections.filter(section => section.type === TableHeader)
    .flatMap(section => elements(section.props.children)).flatMap(row => elements(row.props.children));
  const labels = heads.map(head => labelText(head.props.children));
  const rows = sections.filter(section => section.type === TableBody || section.type === TableFooter)
    .flatMap(section => elements(section.props.children));
  const imageIndex = labels.findIndex(label => /^(photo|image)$/i.test(label));
  const actionIndexes = labels.map((label, i) => /^(actions?|options|manage)$/i.test(label) ? i : -1).filter(i => i >= 0);
  const nameIndex = labels.findIndex(label => /^(product( name| & sku)?|brand & shoe model|promotion( name)?|name|customer|invoice #|receipt #|security action)$/i.test(label));
  const primaryIndex = nameIndex >= 0 ? nameIndex : labels.findIndex((_, i) => i !== imageIndex && !actionIndexes.includes(i));
  const identifierIndex = labels.findIndex(label => /^(sku|period|timestamp|brand|contact)$/i.test(label));
  const keyIndexes = labels.map((label, i) => /price|srp|stock|status|amount|total|quantity|qty|revenue|net sales|date|discount|role/i.test(label) ? i : -1)
    .filter(i => i >= 0 && i !== primaryIndex && !actionIndexes.includes(i)).slice(0, 4);
  return (
    <div data-slot="mobile-records" className="mobile-records" aria-label={label || 'Records'}>
      {heads.filter((_, i) => !labels[i]).map((head, i) => <div key={i} className="mobile-record-selection">{head.props.children}</div>)}
      {rows.length === 0 && <p className="mobile-record-empty">No records to display.</p>}
      {rows.map((row, index) => {
        const cells = elements(row.props.children);
        if (cells.length === 1 && (cells[0].props.colSpan ?? 1) > 1) {
          return <div className="mobile-record-empty" key={row.key ?? index}>{cells[0].props.children}</div>;
        }
        const remaining = cells.map((_, i) => i).filter(i => i !== imageIndex && i !== primaryIndex && i !== identifierIndex && !keyIndexes.includes(i) && !actionIndexes.includes(i));
        const field = (i: number) => cells[i] && <div key={i} data-field={labels[i]} className={`mobile-record-field${/status/i.test(labels[i]) ? ' mobile-record-field-wide' : ''}`} onClick={cells[i].props.onClick}>
          <dt>{labels[i] || 'Selection'}</dt><dd>{cells[i].props.children}</dd>
        </div>;
        return (
          <article data-slot="mobile-record" className="mobile-record" key={row.key ?? index}>
            <div className="mobile-record-heading">
              {imageIndex >= 0 && <div className="mobile-record-image">{cells[imageIndex]?.props.children}</div>}
              <div className="min-w-0 flex-1"><div className="mobile-record-title">{cells[primaryIndex]?.props.children}</div>
                {identifierIndex >= 0 && identifierIndex !== primaryIndex && <div className="mobile-record-identifier">{cells[identifierIndex]?.props.children}</div>}
              </div>
            </div>
            {row.props.mobileSummary}
            <dl className="mobile-record-facts">{keyIndexes.map(field)}</dl>
            {remaining.length > 0 && <details className="mobile-record-details">
              <summary>View details <span aria-hidden="true">⌄</span></summary>
              <dl>{remaining.map(field)}</dl>
            </details>}
            {actionIndexes.map(i => cells[i] && <details className="mobile-record-actions" key={i}>
              <summary>Actions <span aria-hidden="true">⋯</span></summary>
              <div onClick={cells[i].props.onClick}>{labelActions(cells[i].props.children)}</div>
            </details>)}
            {row.props.onClick && <button type="button" className="mobile-record-open" onClick={row.props.onClick}>Open record</button>}
          </article>
        );
      })}
    </div>
  );
}

function Table({ className, children, mobileLayout = 'cards', ...props }: React.ComponentProps<"table"> & { mobileLayout?: 'cards' | 'table' }) {
  const mobile = useIsMobile();
  if (mobile && mobileLayout === 'cards') return <MobileRecords label={props['aria-label']} >{children}</MobileRecords>;
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      >{children}</table>
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "bg-muted/50 border-t font-medium [&>tr]:last:border-b-0",
        className,
      )}
      {...props}
    />
  );
}

function TableRow({ className, mobileSummary: _mobileSummary, ...props }: React.ComponentProps<"tr"> & { mobileSummary?: React.ReactNode }) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("text-muted-foreground mt-4 text-sm", className)}
      {...props}
    />
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};
