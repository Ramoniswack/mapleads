import {
  Accessibility, Baby, Banknote, BedDouble, Beef, Beer, Bike, Bone, BookOpen, Building2, Calculator,
  Camera, Car, CarFront, Code, Coffee, Croissant, CupSoda, DraftingCompass, Droplets, Dumbbell,
  FlaskConical, Flower, Flower2, Fuel, Gem, Glasses, Globe, GraduationCap, Guitar, Hammer, HandHeart,
  HardHat, Hospital, House, IceCreamCone, KeyRound, Landmark, Languages, Laptop, Leaf, Library,
  Megaphone, MonitorSmartphone, Mountain, Music, Package, Palette, Palmtree, PartyPopper, PawPrint,
  PencilLine, PersonStanding, Pill, Plane, Printer, Ruler, Sailboat, Sandwich, Scale, School, Scissors,
  ShieldCheck, Ship, Shirt, ShoppingCart, Smartphone, Smile, Sofa, Sparkles, Stethoscope, Tag, Tent,
  UtensilsCrossed, WashingMachine, Wind, Wine, Wrench, type LucideIcon,
} from "lucide-react";

const byCategory: Record<string, LucideIcon> = {
  accountant: Calculator, architect: DraftingCompass, ayurveda: Leaf, bakery: Croissant,
  bank: Landmark, bar: Beer, beauty: Sparkles, bike_rental: Bike, boat_rental: Ship, bookshop: Library,
  butcher: Beef, cafe: Coffee, camping: Tent, car_dealer: CarFront, car_rental: Car,
  car_repair: Wrench, car_wash: Droplets, clinic: Stethoscope, clothes: Shirt, college: GraduationCap,
  construction: HardHat, consultancy: Globe, courier: Package, coworking: Laptop, dentist: Smile,
  driving_school: CarFront, electronics: Smartphone, event_venue: PartyPopper, fast_food: Sandwich,
  florist: Flower, fuel: Fuel, furniture: Sofa, gym: Dumbbell, hairdresser: Scissors,
  handicraft: Palette, hardware: Hammer, homestay: House, hospital: Hospital, hotel: BedDouble,
  insurance: ShieldCheck, it_company: Code, jewelry: Gem, kindergarten: Baby, lab: FlaskConical,
  language_school: Languages, laundry: WashingMachine, lawyer: Scale, liquor: Wine,
  marketing: Megaphone, motorcycle_shop: Bike, music_school: Guitar, ngo: HandHeart, nightclub: Music,
  optician: Glasses, outdoor_gear: Mountain, paragliding: Wind, pet_shop: Bone, pharmacy: Pill,
  phone_repair: MonitorSmartphone, photo_studio: Camera, physiotherapy: Accessibility,
  printing: Printer, rafting: Sailboat, real_estate: Building2, remittance: Banknote, rental: KeyRound,
  resort: Palmtree, restaurant: UtensilsCrossed, school: School, spa: Flower2,
  supermarket: ShoppingCart, sweets: IceCreamCone, tailor: Ruler, tea_shop: CupSoda,
  test_prep: PencilLine, travel_agency: Plane, tuition: BookOpen, vet: PawPrint, yoga: PersonStanding,
};

// OSM values whose category name differs, for places found by name or tag.
const byValue: Record<string, string> = {
  guest_house: "hotel", hostel: "hotel", motel: "hotel", doctors: "clinic", food_court: "restaurant",
  pub: "bar", barber: "hairdresser", convenience: "supermarket", fitness_centre: "gym", veterinary: "vet",
  travel_agent: "travel_agency", estate_agent: "real_estate", educational_institution: "consultancy",
  consulting: "consultancy", bureau_de_change: "remittance", money_transfer: "remittance",
  motorcycle_rental: "bike_rental", bicycle_rental: "bike_rental", free_flying: "paragliding",
  events_venue: "event_venue", mobile_phone: "electronics", car: "car_dealer", copyshop: "printing",
};

export function CategoryIcon({ name, kind, className }: { name?: string; kind?: string; className?: string }) {
  const Icon = (name && byCategory[name]) || (kind && (byCategory[kind] || byCategory[byValue[kind]])) || Tag;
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
