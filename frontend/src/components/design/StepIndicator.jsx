export function StepIndicator({ currentStep, totalSteps }) {
  return (
    <div className="flex items-center justify-center space-x-4 mb-6">
      {[...Array(totalSteps)].map((_, i) => {
        const step = i + 1;
        const isActive = step === currentStep;
        const isPast = step < currentStep;
        
        return (
          <div key={step} className="flex items-center">
            <div 
              className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-semibold transition-colors ${isActive ? 'bg-sage-accent text-btn-primary-text' : isPast ? 'bg-card-border text-text-muted' : 'bg-app-bg border border-card-border text-text-muted'}`}
            >
              {step}
            </div>
            {step !== totalSteps && (
              <div className={`w-8 h-px mx-2 ${isPast ? 'bg-sage-accent' : 'bg-card-border'}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}
