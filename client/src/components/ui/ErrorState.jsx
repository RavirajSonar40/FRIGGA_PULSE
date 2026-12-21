export default function ErrorState({ message, onRetry, className = '' }) {
  if (!message) return null;
  return (
    <div role="alert" className={`rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive ${className}`}>
      <p>{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 rounded-md border border-destructive/40 px-3 py-1.5 text-xs font-medium">
          Retry
        </button>
      )}
    </div>
  );
}
