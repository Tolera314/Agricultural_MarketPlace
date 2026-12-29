'use client';

import React from 'react';
import Image from 'next/image';
import { MessageSquare, Heart, Plus, Trash2, Package } from 'lucide-react';
import { RatingSummary } from '@/components/ratings/RatingSummary';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { formatProductLocationRange } from '@/lib/distance';

export interface BuyerCommunityLocationsTabsProps {
  activeTab: 'farmers' | 'favorites' | 'addresses';
  savedFarmers: any[];
  favorites: any[];
  addresses: any[];
  onNavigateProducts: () => void;
  onStartChatWithFarmer: (farmerId: string) => void;
  onViewFarmerHarvest: (farmerName: string) => void;
  onToggleSavedFarmer: (farmerId: string) => void;
  onAddToCart: (product: any, quantity: number) => void;
  onOpenNewAddressModal: () => void;
  onOpenEditAddressModal: (addr: any) => void;
  onSetDefaultAddress: (addr: any) => void;
  onDeleteAddress: (addrId: string) => void;
}

export default function BuyerCommunityLocationsTabs({
  activeTab,
  savedFarmers,
  favorites,
  addresses,
  onNavigateProducts,
  onStartChatWithFarmer,
  onViewFarmerHarvest,
  onToggleSavedFarmer,
  onAddToCart,
  onOpenNewAddressModal,
  onOpenEditAddressModal,
  onSetDefaultAddress,
  onDeleteAddress,
}: BuyerCommunityLocationsTabsProps) {
  if (activeTab === 'farmers') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-display font-bold text-[#1E2923] dark:text-white">
            Saved Farmers
          </h2>
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
            Direct access to your trusted local producers and their current harvest
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-start">
          {savedFarmers.length === 0 ? (
            <div className="col-span-full bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] p-8 text-center space-y-3">
              <p className="text-sm font-bold text-[#1E2923] dark:text-white">No saved farmers yet</p>
              <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
                Save farmers from your overview or product pages for quick direct reordering.
              </p>
              <button
                onClick={onNavigateProducts}
                className="px-4 py-2 rounded-xl bg-[#075C3B] text-white text-xs font-bold cursor-pointer"
              >
                Explore Harvest Catalog
              </button>
            </div>
          ) : savedFarmers.map((farmer) => (
            <div
              key={farmer.id}
              className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] p-5 shadow-xs space-y-4"
            >
              <div className="flex items-center gap-3.5">
                <UserAvatar
                  src={farmer.avatarUrl}
                  name={farmer.name}
                  size="lg"
                  className="border border-[#E5EDE7] dark:border-[#132A20] shrink-0"
                />
                <div>
                  <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
                    {farmer.name}
                  </h3>
                  <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
                    {farmer.farmName}
                  </p>
                  <div className="mt-1">
                    <RatingSummary
                      compact
                      averageRating={farmer.rating}
                      totalReviews={farmer.reviewsCount}
                    />
                  </div>
                </div>
              </div>

              <div className="text-xs space-y-1 text-[#517663] dark:text-[#88B8A0]">
                <div><strong>Location:</strong> {farmer.locationName} ({farmer.distanceKm} km away)</div>
                <div><strong>Harvest Range:</strong> {farmer.priceRangeDisplay}</div>
                <div><strong>Main Crops:</strong> {farmer.productsSummary}</div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[#E5EDE7] dark:border-[#132A20]">
                <button
                  type="button"
                  onClick={() => onStartChatWithFarmer(farmer.id)}
                  className="py-1.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-[#075C3B] dark:text-[#34D399] hover:bg-emerald-100 border border-emerald-200/50 text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Message</span>
                </button>
                <button
                  onClick={() => onViewFarmerHarvest(farmer.name)}
                  className="flex-1 py-1.5 rounded-xl bg-[#075C3B] hover:bg-[#05482D] text-white text-xs font-bold transition-colors cursor-pointer text-center"
                >
                  View Harvest
                </button>
                <button
                  onClick={() => onToggleSavedFarmer(farmer.id)}
                  className="p-2 rounded-xl bg-[#EBF2EE] dark:bg-[#11241B] text-emerald-700 dark:text-emerald-400 hover:text-red-600 transition-colors cursor-pointer"
                  title="Saved"
                >
                  <Heart className="w-4 h-4 fill-current" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (activeTab === 'favorites') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-display font-bold text-[#1E2923] dark:text-white">
            Favorite Products
          </h2>
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
            Quickly repurchase your preferred seasonal produce
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-start">
          {favorites.length === 0 ? (
            <div className="col-span-full bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] p-8 text-center space-y-3">
              <p className="text-sm font-bold text-[#1E2923] dark:text-white">No favorite produce saved yet</p>
              <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
                Tap the heart icon on any produce card to save it here for quick reordering.
              </p>
              <button
                onClick={onNavigateProducts}
                className="px-4 py-2 rounded-xl bg-[#075C3B] text-white text-xs font-bold cursor-pointer"
              >
                Browse Produce
              </button>
            </div>
          ) : favorites.map((prod) => (
            <div
              key={prod.id}
              className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] p-4 shadow-xs space-y-3"
            >
              <div className="relative h-36 w-full rounded-xl overflow-hidden bg-[#EBF2EE] dark:bg-[#091812] flex items-center justify-center">
                {prod.imageUrl || prod.images?.[0]?.url ? (
                  <Image
                    src={prod.imageUrl || prod.images?.[0]?.url}
                    alt={prod.name}
                    fill
                    className="object-cover"
                  />
                ) : (
                  <Package className="w-8 h-8 text-[#075C3B]/45 dark:text-[#34D399]/50" />
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-[#1E2923] dark:text-white">
                  {prod.name}
                </span>
                <span className="text-xs font-bold text-[#075C3B] dark:text-[#34D399]">
                  ETB {prod.pricePerUnit} /{prod.unit}
                </span>
              </div>
              <p className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                {prod.farmerName} •{' '}
                {formatProductLocationRange({
                  originCity: prod.originCity,
                  distanceKm: prod.distanceKm,
                  distanceRangeDisplay: prod.distanceRangeDisplay,
                })}
              </p>
              <button
                onClick={() => onAddToCart(prod, 1)}
                className="w-full py-2 bg-[#075C3B] hover:bg-[#05482D] text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Add to Cart
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-display font-bold text-[#1E2923] dark:text-white">
            Delivery Addresses
          </h2>
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
            Manage destinations for direct farm distribution
          </p>
        </div>
        <button
          onClick={onOpenNewAddressModal}
          className="px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05482D] text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Address</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {addresses.map((addr) => (
          <div
            key={addr.id}
            className="bg-white dark:bg-[#0D221A] p-5 rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] shadow-xs space-y-3 relative"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#1E2923] dark:text-white">
                  {addr.label}
                </span>
                {addr.isDefault && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-bold">
                    Default
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!addr.isDefault && (
                  <button
                    type="button"
                    onClick={() => onSetDefaultAddress(addr)}
                    className="text-[11px] font-semibold text-[#075C3B] dark:text-[#34D399] hover:underline cursor-pointer"
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenEditAddressModal(addr)}
                  className="text-[11px] font-semibold text-[#517663] dark:text-[#88B8A0] hover:underline cursor-pointer"
                >
                  Edit
                </button>
                <button
                  onClick={() => onDeleteAddress(addr.id)}
                  className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                  title="Delete Address"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="text-xs text-[#517663] dark:text-[#88B8A0] space-y-1">
              <div>{addr.streetAddress}</div>
              <div>{addr.city} {addr.subcity ? `(${addr.subcity})` : ''}</div>
              {addr.deliveryNotes && (
                <div className="text-[11px] italic text-[#7A9988]">
                  Note: {addr.deliveryNotes}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
