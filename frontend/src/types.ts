export interface MarketLocation {
  id: string;
  name: string;
  region: string;
  state: string;
  lat: number;
  lng: number;
  radiusMiles: number;
  activeFarmersCount: number;
  hubName: string;
}

export interface Farmer {
  id: string;
  name: string;
  farmName: string;
  locationName: string;
  lat: number;
  lng: number;
  baseDistanceMiles: number;
  specialty: string;
  bio: string;
  accreditation: string;
  harvestPractices: string;
  avatarUrl: string;
  establishedYear: number;
  deliveryWindow: string;
  featuredProduce: string[];
}

export interface Product {
  id: string;
  name: string;
  category: 'vegetables' | 'fruits' | 'grains' | 'legumes' | 'dairy' | 'specialty';
  farmerId: string;
  farmerName: string;
  farmName: string;
  farmerLocation: string;
  price: number;
  unit: string;
  availableQty: number;
  minimumOrder: number;
  harvestDate: string;
  cultivationMethod: 'Certified Organic' | 'Regenerative' | 'Heirloom / Natural' | 'Pesticide-Free' | 'Pasture-Raised';
  originCity: string;
  isIntercityEligible: boolean;
  image: string;
  description: string;
  storageNotes: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export type UserRole = 'buyer' | 'farmer' | 'retailer' | 'wholesaler' | 'delivery' | 'admin';

export interface PublicTrendingProduct {
  listingId: string;
  productName: string;
  categoryName: string;
  unit: string;
  minPrice: number;
  maxPrice: number;
  avgPrice?: number;
  listingsCount: number;
  orderCount?: number;
  recent7dOrders?: number;
  trendSignal?: string;
  cityName: string;
  qualityGrade: string;
  imageUrl?: string | null;
}

export interface PublicMarketplaceOverview {
  stats: {
    verifiedFarmersCount: number;
    activeBuyersCount: number;
    activeCitiesCount: number;
    totalProductsCount: number;
    deliverySuccessRatePct: number | null;
    finishedDeliveriesCount: number;
  };
  cities: Array<{
    id: string;
    name: string;
    region: string;
    latitude: number;
    longitude: number;
    activeFarmersCount: number;
  }>;
  hasActiveDemandTrends?: boolean;
  featuredMarketPrice: PublicTrendingProduct | null;
  trendingProducts?: PublicTrendingProduct[];
  testimonials: Array<{
    id: string;
    name: string;
    role: string;
    location: string;
    rating: number;
    quote: string;
    avatarUrl: string | null;
  }>;
}
