import { MarketLocation } from '../types';

const avatarAbebe = '/images/avatar_abebe_hd.jpg';
const avatarSelamawit = '/images/avatar_selamawit_hd.jpg';
const avatarMekonnen = '/images/avatar_mekonnen_hd.jpg';

export const TESTIMONIALS_DATA = [
  {
    id: 'test-1',
    name: 'Abebe Tadesse',
    role: 'Farmer • Oromia',
    quote: '"This platform helps me sell my harvest at a fair price. I get orders from nearby buyers and beyond."',
    avatar: avatarAbebe,
    rating: 5,
  },
  {
    id: 'test-2',
    name: 'Selamawit Kebede',
    role: 'Buyer • Addis Ababa',
    quote: '"I find fresh, quality products near my location. The delivery is fast and reliable. Highly recommended!"',
    avatar: avatarSelamawit,
    rating: 5,
  },
  {
    id: 'test-3',
    name: 'Mekonnen Girma',
    role: 'Delivery Worker • Addis Ababa',
    quote: '"The work is flexible and well organized. I receive orders close to my location."',
    avatar: avatarMekonnen,
    rating: 5,
  },
];

export function calculateDistanceMiles(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 3958.8; // Radius of the Earth in miles
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;
  return Math.round(distance * 10) / 10;
}

export const SUPPORTED_LOCATIONS: MarketLocation[] = [
  {
    id: 'addis-ababa',
    name: 'Addis Ababa Central',
    region: 'Shewa',
    state: 'Ethiopia',
    lat: 9.03,
    lng: 38.74,
    radiusMiles: 30,
    activeFarmersCount: 124,
    hubName: 'Bole Agri Hub',
  },
  {
    id: 'dire-dawa',
    name: 'Dire Dawa Intercity Hub',
    region: 'Eastern Region',
    state: 'Ethiopia',
    lat: 9.59,
    lng: 41.86,
    radiusMiles: 45,
    activeFarmersCount: 88,
    hubName: 'Eastern Logistics Depot',
  },
  {
    id: 'hawassa',
    name: 'Hawassa Lake Basin',
    region: 'Sidama',
    state: 'Ethiopia',
    lat: 7.05,
    lng: 38.48,
    radiusMiles: 35,
    activeFarmersCount: 0,
    hubName: 'Sidama Fresh Cooperative',
  },
];
