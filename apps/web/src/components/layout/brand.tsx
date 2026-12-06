export function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-emerald-600 text-sm font-bold text-white shadow-sm ring-1 ring-emerald-400/30">
        L
      </div>
      {!collapsed && (
        <span className="text-base font-semibold tracking-tight">
          Logi<span className="text-primary font-bold">Saar</span>
          <span className="ml-1 text-xs font-normal text-muted-foreground">CRM</span>
        </span>
      )}
    </div>
  );
}
