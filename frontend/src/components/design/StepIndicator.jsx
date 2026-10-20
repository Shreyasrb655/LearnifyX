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
              className={`flex items-center justify-center w-9 h-9 rounded-full text-sm font-bold transition-all duration-300 ${isActive ? 'bg-gradient-to-br from-sage-accent to-accent-2 text-white shadow-lg shadow-accent-2/30 ring-4 ring-accent-2/15' : isPast ? 'bg-sage-accent/15 text-sage-accent border border-sage-accent/40' : 'bg-app-bg border border-card-border text-text-muted'}`}
            >
              {step}
            </div>
            {step !== totalSteps && (
              <div className={`w-12 h-0.5 mx-2 rounded-full ${isPast ? 'bg-gradient-to-r from-sage-accent to-accent-2' : 'bg-card-border'}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}
