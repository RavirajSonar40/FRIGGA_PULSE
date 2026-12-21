import { Menu } from 'lucide-react';

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '?';
}

export default function Header({ section, user, onOpenMenu, menuOpen = false }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur sm:px-8">
      <button type="button" className="rounded-md p-2 lg:hidden" aria-label="Open navigation menu" aria-controls="app-sidebar" aria-expanded={menuOpen} onClick={onOpenMenu}>
        <Menu className="size-5" aria-hidden="true" />
      </button>
      <div className="min-w-0" aria-label="Page context">
        <p className="truncate text-sm text-muted-foreground">Workspace <span className="mx-2 text-border" aria-hidden="true">/</span> <span className="font-semibold text-foreground">{section}</span></p>
      </div>
      <div className="ml-auto flex min-w-0 items-center gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{initials(user?.name)}</span>
          <div className="hidden min-w-0 sm:block">
            <p className="truncate text-sm font-medium leading-tight">{user?.name || 'Account'}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          </div>
        </div>
      </div>
    </header>
  );
}
