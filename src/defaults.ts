import type { Category } from './db';

export interface DefaultCat {
  name: string;
  color: string;
  subs: string[];
}

// Kategorier som i Luksusfælden
export const DEFAULT_CATEGORIES: DefaultCat[] = [
  { name: 'Hus', color: '#2563eb', subs: ['Vedligeholdelse', 'Møbler og boligtilbehør', 'Hus- og haveservice'] },
  { name: 'Transport', color: '#dc2626', subs: ['Brændstof', 'Parkering', 'Offentlig transport', 'Service og reparation'] },
  { name: 'Dagligvarer', color: '#16a34a', subs: ['Supermarked', 'Take away og fast food', 'Specialbutik'] },
  {
    name: 'Faste udgifter',
    color: '#9333ea',
    subs: ['Telefon, internet og streaming', 'Apps, software og medier', 'Aviser, blade og bøger'],
  },
  { name: 'Gældsafvikling', color: '#ea580c', subs: [] },
  { name: 'Opsparing', color: '#0d9488', subs: [] },
  {
    name: 'Diverse',
    color: '#64748b',
    subs: ['Fritid og oplevelser', 'Café og restaurant', 'Elektronik og gadgets', 'Tøj og personlig pleje', 'Sundhed', 'Overførsler'],
  },
];

// Bankens egne kategorier -> vores kategorier
export const BANK_MAP: Record<string, string> = {
  Dagligvarer: 'Dagligvarer > Supermarked',
  'Take away og fast food': 'Dagligvarer > Take away og fast food',
  Specialbutik: 'Dagligvarer > Specialbutik',
  Vedligeholdelse: 'Hus > Vedligeholdelse',
  'Møbler og boligtilbehør': 'Hus > Møbler og boligtilbehør',
  'Hus- og haveservice': 'Hus > Hus- og haveservice',
  Brændstof: 'Transport > Brændstof',
  'Parkering og pladsleje': 'Transport > Parkering',
  'Taxa og offentlig transport': 'Transport > Offentlig transport',
  'Service og reparation': 'Transport > Service og reparation',
  'Transport (Andet)': 'Transport',
  'Telefon, internet, streaming og TV': 'Faste udgifter > Telefon, internet og streaming',
  'Film, musik, apps og software': 'Faste udgifter > Apps, software og medier',
  'Aviser, blade og bøger': 'Faste udgifter > Aviser, blade og bøger',
  'Café, restaurant og bar': 'Diverse > Café og restaurant',
  'Koncert, biograf og museum': 'Diverse > Fritid og oplevelser',
  'Sport og fritidsaktiviteter': 'Diverse > Fritid og oplevelser',
  'Hotel og camping': 'Diverse > Fritid og oplevelser',
  'Fritid (Andet)': 'Diverse > Fritid og oplevelser',
  'Spil og legetøj': 'Diverse > Fritid og oplevelser',
  'Cykler og andet udstyr': 'Diverse > Fritid og oplevelser',
  'Elektronik og gadgets': 'Diverse > Elektronik og gadgets',
  'Tøj, sko og accessories': 'Diverse > Tøj og personlig pleje',
  'Hår- og hudpleje': 'Diverse > Tøj og personlig pleje',
  'Tandlæge, læge og medicin': 'Diverse > Sundhed',
  'Andet (Overførsel)': 'Diverse > Overførsler',
  'Lån og gæld (Andet)': 'Gældsafvikling',
};

export const PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0d9488', '#64748b', '#db2777', '#ca8a04', '#0891b2'];

export function pathOf(cat: Category, cats: Category[]): string {
  const parent = cat.parentId != null ? cats.find((c) => c.id === cat.parentId) : undefined;
  return parent ? `${parent.name} > ${cat.name}` : cat.name;
}

const norm = (s: string) => s.trim().toLowerCase();

/** Finder kategori ud fra "Hoved > Under" – falder tilbage til hovedkategori eller et unikt navn. */
export function findByPath(path: string, cats: Category[]): Category | undefined {
  const parts = path.split('>').map(norm).filter(Boolean);
  if (parts.length === 0) return undefined;
  const main = cats.find((c) => c.parentId == null && norm(c.name) === parts[0]);
  if (parts.length >= 2 && main) {
    const sub = cats.find((c) => c.parentId === main.id && norm(c.name) === parts[1]);
    if (sub) return sub;
    return main;
  }
  if (main) return main;
  const last = parts[parts.length - 1];
  return cats.find((c) => norm(c.name) === last);
}

export function fallbackCategory(cats: Category[]): Category | undefined {
  return cats.find((c) => c.parentId == null && norm(c.name) === 'diverse') ?? cats.find((c) => c.parentId == null);
}
