export default function LoadingState({ label = 'Loading…', className = '' }) {
  return (
    <p role="status" aria-live="polite" className={`p-6 text-center text-sm text-muted-foreground ${className}`}>
      {label}
    </p>
  );
}
