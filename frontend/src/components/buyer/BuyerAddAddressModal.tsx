'use client';

import React from 'react';
import { X, MapPin, Loader2, Navigation } from 'lucide-react';
import { LocationMap } from '@/components/map/LocationMap';
import { CustomerLocationMarker } from '@/components/map/CustomerLocationMarker';
import { locationApi } from '@/lib/locationApi';

export interface BuyerAddressFormState {
  label: string;
  streetAddress: string;
  city: string;
  subcity: string;
  latitude: number;
  longitude: number;
  isDefault: boolean;
  deliveryNotes: string;
}

export interface BuyerAddAddressModalProps {
  open: boolean;
  editingAddressId: string | null;
  addressForm: BuyerAddressFormState;
  setAddressForm: React.Dispatch<React.SetStateAction<BuyerAddressFormState>>;
  isDetectingAddressGps: boolean;
  addressGpsStatus: string | null;
  setAddressGpsStatus: (status: string | null) => void;
  onDetectAddressLocation: () => void;
  onCreateAddress: (e: React.FormEvent) => void;
  onClose: () => void;
}

export default function BuyerAddAddressModal({
  open,
  editingAddressId,
  addressForm,
  setAddressForm,
  isDetectingAddressGps,
  addressGpsStatus,
  setAddressGpsStatus,
  onDetectAddressLocation,
  onCreateAddress,
  onClose,
}: BuyerAddAddressModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] max-w-md w-full p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between pb-2 border-b border-[#E5EDE7] dark:border-[#132A20]">
          <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
            {editingAddressId ? 'Edit Delivery Address' : 'Add Delivery Address'}
          </h3>
          <button onClick={onClose} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={onCreateAddress} className="space-y-3 text-xs">
          <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-300">
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                <span>Real-World Drop-off Telemetry</span>
              </div>
              <button
                type="button"
                onClick={onDetectAddressLocation}
                disabled={isDetectingAddressGps}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isDetectingAddressGps ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Detecting...</span>
                  </>
                ) : (
                  <>
                    <Navigation className="w-3 h-3" />
                    <span>Auto-Detect Real GPS</span>
                  </>
                )}
              </button>
            </div>
            {addressGpsStatus && (
              <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                {addressGpsStatus}
              </p>
            )}
            <div className="flex items-center gap-2 text-[10px] text-gray-500 font-mono">
              <span>Lat: {addressForm.latitude.toFixed(4)}° N</span>
              <span>·</span>
              <span>Lon: {addressForm.longitude.toFixed(4)}° E</span>
              <span className="text-emerald-600 font-semibold">(Turn-by-turn courier precision)</span>
            </div>
            <LocationMap
              center={{ latitude: addressForm.latitude, longitude: addressForm.longitude }}
              zoom={14}
              heightClassName="h-44"
              searchPlaceholder="Search neighborhood, subcity, or landmark..."
              onSearchPlaceSelect={(place) => {
                setAddressForm((prev) => ({
                  ...prev,
                  latitude: place.latitude,
                  longitude: place.longitude,
                  city: prev.city.trim() ? prev.city : (place.region || prev.city),
                  streetAddress: prev.streetAddress.trim() ? prev.streetAddress : place.label,
                }));
                setAddressGpsStatus(`Pin selected: ${place.label}`);
              }}
              onMapClick={(coords) => {
                setAddressForm((prev) => ({
                  ...prev,
                  latitude: coords.latitude,
                  longitude: coords.longitude,
                }));
                setAddressGpsStatus('Resolving selected map address...');
                locationApi
                  .reverseGeocode(coords.latitude, coords.longitude)
                  .then((rev) => {
                    setAddressGpsStatus(`Pin set: ${rev.label}`);
                    setAddressForm((prev) => ({
                      ...prev,
                      city: rev.city || prev.city,
                      subcity: rev.subcity || prev.subcity,
                      streetAddress: prev.streetAddress.trim()
                        ? prev.streetAddress
                        : rev.streetAddress || rev.label,
                    }));
                  })
                  .catch(() => {
                    setAddressGpsStatus('Map pin adjusted.');
                  });
              }}
              caption="Tap map to refine drop-off gate pin"
            >
              <CustomerLocationMarker
                latitude={addressForm.latitude}
                longitude={addressForm.longitude}
                addressLabel={addressForm.streetAddress || addressForm.label || 'Delivery Pin'}
              />
            </LocationMap>
          </div>

          <div>
            <label className="block font-bold text-[#517663] mb-1">Label</label>
            <input
              type="text"
              required
              value={addressForm.label}
              onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })}
              placeholder="e.g. Home, Office, Farm Gate"
              className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
            />
          </div>

          <div>
            <label className="block font-bold text-[#517663] mb-1">Street Address</label>
            <input
              type="text"
              required
              value={addressForm.streetAddress}
              onChange={(e) => setAddressForm({ ...addressForm, streetAddress: e.target.value })}
              placeholder="e.g. Bole Subcity, Woreda 03, House 412"
              className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-bold text-[#517663] mb-1">City</label>
              <input
                type="text"
                required
                value={addressForm.city}
                onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })}
                className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#517663] mb-1">Subcity (Optional)</label>
              <input
                type="text"
                value={addressForm.subcity}
                onChange={(e) => setAddressForm({ ...addressForm, subcity: e.target.value })}
                placeholder="Bole, Kirkos, Yeka"
                className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-[#517663] mb-1">Delivery Notes (Optional)</label>
            <textarea
              rows={2}
              value={addressForm.deliveryNotes}
              onChange={(e) => setAddressForm({ ...addressForm, deliveryNotes: e.target.value })}
              placeholder="Gate color, landmark, or courier contact instruction"
              className="w-full p-2.5 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D]"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="defCheck"
              checked={addressForm.isDefault}
              onChange={(e) => setAddressForm({ ...addressForm, isDefault: e.target.checked })}
              className="w-4 h-4 accent-[#075C3B]"
            />
            <label htmlFor="defCheck" className="text-xs font-semibold cursor-pointer">
              Set as default delivery address
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-[#075C3B] hover:bg-[#05482D] text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              Save Address
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
