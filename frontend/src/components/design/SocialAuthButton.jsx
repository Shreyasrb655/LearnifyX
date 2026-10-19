export function SocialAuthButton({ provider, icon: Icon }) {
  return (
    <button
      type="button"
      disabled
      className="w-full flex justify-center items-center gap-3 py-2.5 px-4 border border-card-border rounded-full shadow-sm bg-card-bg text-sm font-medium text-text-muted opacity-50 cursor-not-allowed transition-all"
    >
      <Icon className="h-5 w-5" />
      Sign in with {provider}
    </button>
  );
}
