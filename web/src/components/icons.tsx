import {
  Baby, Beer, BedDouble, Building2, Calculator, Coffee, Croissant, Dumbbell, Flower2, Gem, Glasses,
  GraduationCap, Hammer, Hospital, Landmark, Laptop, PawPrint, Pill, Plane, Sandwich, Scale, School,
  Scissors, Shirt, ShoppingCart, Smartphone, Smile, Sofa, Sparkles, Stethoscope, Tag, UtensilsCrossed,
  Wrench, type LucideIcon,
} from "lucide-react";

const byCategory: Record<string, LucideIcon> = {
  accountant: Calculator, bakery: Croissant, bank: Landmark, bar: Beer, beauty: Sparkles, cafe: Coffee,
  car_repair: Wrench, clinic: Stethoscope, clothes: Shirt, college: GraduationCap, coworking: Laptop,
  dentist: Smile, electronics: Smartphone, fast_food: Sandwich, furniture: Sofa, gym: Dumbbell,
  hairdresser: Scissors, hardware: Hammer, hospital: Hospital, hotel: BedDouble, jewelry: Gem,
  kindergarten: Baby, lawyer: Scale, optician: Glasses, pharmacy: Pill, real_estate: Building2,
  restaurant: UtensilsCrossed, school: School, spa: Flower2, supermarket: ShoppingCart,
  travel_agency: Plane, vet: PawPrint,
};

export function CategoryIcon({ name, className }: { name?: string; className?: string }) {
  const Icon = (name && byCategory[name]) || Tag;
  return <Icon className={className} aria-hidden />;
}

type P = { className?: string };

export function FacebookIcon({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.9v3h2.6V21h3z" />
    </svg>
  );
}

export function InstagramIcon({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
    </svg>
  );
}

export function GitHubIcon({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 2.9.8.1-.7.4-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.3 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z" />
    </svg>
  );
}
