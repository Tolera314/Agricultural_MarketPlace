'use client';

import React from 'react';
import { LocationMap } from '@/components/map/LocationMap';
import { RadiusCircle } from '@/components/map/RadiusCircle';
import { UserLocationMarker } from '@/components/map/UserLocationMarker';
import { FarmerMapMarker } from '@/components/map/FarmerMapMarker';
import type { NearbyFarmerItem } from '@/lib/locationApi';

export interface BuyerNearbyMapCardProps {
  activeCoords: { latitude: number; longitude: number; accuracy?: number | null };
  postgisFarmers: NearbyFarmerItem[] | null;
  searchRadiusKm: number;
  loadingNearbyMap: boolean;
  onSelectFarmer: (query: string) => void;
}

export default function BuyerNearbyMapCard({
  activeCoords,
  postgisFarmers,
  searchRadiusKm,
  loadingNearbyMap,
  onSelectFarmer,
}: BuyerNearbyMapCardProps) {
  return (
    <LocationMap
      center={activeCoords}
      boundsPoints={[
        activeCoords,
        ...(postgisFarmers || []).map((f) => ({
          latitude: f.farmLatitude,
          longitude: f.farmLongitude,
        })),
      ]}
      heightClassName="h-56"
      loading={loadingNearbyMap}
      caption={`${(postgisFarmers || []).length} farm(s) within ${searchRadiusKm} km straight-line radius`}
    >
      <RadiusCircle
        latitude={activeCoords.latitude}
        longitude={activeCoords.longitude}
        radiusKm={searchRadiusKm}
      />
      <UserLocationMarker
        latitude={activeCoords.latitude}
        longitude={activeCoords.longitude}
        accuracyMeters={activeCoords.accuracy}
      />
      {(postgisFarmers || []).map((pf) => (
        <FarmerMapMarker
          key={pf.farmerId}
          latitude={pf.farmLatitude}
          longitude={pf.farmLongitude}
          farmName={pf.farmName}
          farmerName={pf.fullName}
          distanceKm={pf.straightLineDistanceKm}
          productCount={pf.activeProductCount}
          onClick={() => onSelectFarmer(pf.farmName || pf.fullName)}
        />
      ))}
    </LocationMap>
  );
}
