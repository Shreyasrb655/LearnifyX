import { Check } from 'lucide-react';

export function InterestCheckbox({ label, isSelected, onClick }) {
  return (
    <div 
      onClick={onClick}
      className={`flex items-center justify-between p-4 rounded-xl border cursor-pointer transition-all ${isSelected ? 'border-sage-accent bg-sage-accent/10' : 'border-card-border bg-app-bg hover:border-text-muted/30'}`}
    >
      <span className={`font-medium ${isSelected ? 'text-sage-accent' : 'text-text-main'}`}>{label}</span>
      <div className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${isSelected ? 'bg-sage-accent text-btn-primary-text' : 'border border-card-border'}`}>
        {isSelected && <Check className="w-3.5 h-3.5" />}
      </div>
    </div>
  );
}
