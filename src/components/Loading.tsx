export function Loading() {
  return (
    <div role="status" aria-label="正在加载" className="grid gap-3 p-4">
      <div className="h-4 w-24 rounded-md bg-foreground/8" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-20 rounded-xl bg-foreground/5" />
        <div className="h-20 rounded-xl bg-foreground/5" />
      </div>
    </div>
  )
}
