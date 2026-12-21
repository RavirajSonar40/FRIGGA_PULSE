export default function EmptyState({ title, description, action, className = '' }) {
  return (
    <div className={`p-10 text-center ${className}`}>
      <p className="font-medium">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
