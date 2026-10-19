import { Link } from 'react-router';

export function AuthCard({ title, subtitle, children, footerText, footerLinkText, footerLinkTo }) {
  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden bg-app-bg py-12 px-4 sm:px-6 lg:px-8">
      {/* Decorative blurred background */}
      <div 
        className="absolute inset-0 opacity-10 bg-cover bg-center"
        style={{ backgroundImage: 'url("https://images.unsplash.com/photo-1522202176988-66273c2fd55f?q=80&w=2071&auto=format&fit=crop")' }}
      ></div>
      <div className="absolute inset-0 bg-app-bg/80 backdrop-blur-sm"></div>

      <div className="relative w-full max-w-md space-y-8 bg-card-bg border border-card-border p-8 rounded-3xl shadow-2xl z-10">
        <div className="text-center">
          <h2 className="text-3xl font-extrabold text-text-main tracking-tight">LearnifyX</h2>
          <h3 className="mt-4 text-2xl font-bold text-text-main">{title}</h3>
          {subtitle && <p className="mt-2 text-sm text-text-muted">{subtitle}</p>}
        </div>

        {children}

        {(footerText || footerLinkText) && (
          <div className="mt-6 text-center">
            <p className="text-sm text-text-muted">
              {footerText}{' '}
              <Link to={footerLinkTo} className="font-medium text-sage-accent hover:text-sage-accent/80 transition-colors">
                {footerLinkText}
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
