'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Truck,
  Building2,
  ShieldCheck,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { onboardingApi } from '@/lib/onboardingApi';
import { logisticsApi, VEHICLE_CATEGORIES, ETHIOPIAN_CITIES } from '@/lib/logisticsApi';

export default function TransportProviderOnboardingPage() {
  const router = useRouter();
  const [companyName, setCompanyName] = useState('');
  const [businessLicenseNo, setBusinessLicenseNo] = useState('');
  const [tinNumber, setTinNumber] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [operatingCities, setOperatingCities] = useState<string[]>(['Addis Ababa', 'Hawassa']);

  const [plateNumber, setPlateNumber] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState<string>('MEDIUM_TRUCK_ISUZU_5T');
  const [payloadCapacityKg, setPayloadCapacityKg] = useState<string>('5000');
  const [usableCargoVolumeM3, setUsableCargoVolumeM3] = useState<string>('24');
  const [hasRefrigeration, setHasRefrigeration] = useState(false);

  const [licenseDocUrl, setLicenseDocUrl] = useState('');
  const [insuranceDocUrl, setInsuranceDocUrl] = useState('');
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleCity = (city: string) => {
    setOperatingCities((prev) =>
      prev.includes(city) ? prev.filter((c) => c !== city) : [...prev, city]
    );
  };

  const handleUploadDoc = async (field: 'license' | 'insurance', file?: File) => {
    if (!file) return;
    setUploadingField(field);
    setError(null);
    try {
      const res = await logisticsApi.uploadMedia(file, `provider_${field}`);
      if (field === 'license') setLicenseDocUrl(res.secureUrl);
      else setInsuranceDocUrl(res.secureUrl);
    } catch (err: any) {
      setError(err?.message || 'Document upload failed.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!companyName.trim() || !contactPhone.trim()) {
      setError('Company name and contact phone are required.');
      return;
    }

    setSubmitting(true);
    try {
      await onboardingApi.submitTransportProviderApplication({
        companyName,
        businessLicenseNo,
        tinNumber,
        contactPhone,
        contactEmail,
        operatingCities,
        licenseDocUrl,
        insuranceDocUrl,
        plateNumber,
        vehicleCategory,
        payloadCapacityKg: Number(payloadCapacityKg),
        usableCargoVolumeM3: Number(usableCargoVolumeM3),
        hasRefrigeration,
      });
      router.push('/dashboard/transport?onboardingSuccess=true');
    } catch (err: any) {
      setError(err?.message || 'Unable to submit transport provider onboarding application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#07130D] text-[#1D2B22] dark:text-[#E6F4ED] font-sans">
      <header className="w-full border-b border-[#DEECE2] dark:border-[#163828] bg-white/90 dark:bg-[#0B1E15]/90 backdrop-blur-md px-6 py-4 flex items-center justify-between sticky top-0 z-30">
        <Link href="/" className="flex items-center gap-2.5 font-black text-lg text-[#075C3B] dark:text-[#34D399]">
          <Truck className="w-6 h-6" />
          <span>AgriMarket Freight Onboarding</span>
        </Link>
        <ThemeToggle />
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8">
        <div className="mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold mb-2">
            <ShieldCheck className="w-3.5 h-3.5" /> Commercial Fleet Registration (V1 Inter-City)
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">Register Your Commercial Transport Fleet</h1>
          <p className="text-sm text-[#4C725E] dark:text-[#90B8A3] mt-1">
            Submit your transport operator license, TIN, corridor coverage, and first vehicle so administrators can verify your fleet for inter-city bulk assignments.
          </p>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6 bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-3xl p-6 sm:p-8 shadow-sm">
          <div className="space-y-4">
            <h2 className="text-base font-bold flex items-center gap-2 text-[#075C3B] dark:text-[#34D399]">
              <Building2 className="w-4 h-4" /> Company &amp; Licensing Details
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">Company / Fleet Name *</label>
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g., Abay Rift Freight PLC"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Dispatch Contact Phone *</label>
                <input
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+251911..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Business License No</label>
                <input
                  value={businessLicenseNo}
                  onChange={(e) => setBusinessLicenseNo(e.target.value)}
                  placeholder="ET-MOTL-TRN-..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">TIN Number</label>
                <input
                  value={tinNumber}
                  onChange={(e) => setTinNumber(e.target.value)}
                  placeholder="10-digit Ethiopian TIN"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">Operations Email</label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="dispatch@company.et"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-2">Operating Ethiopian Cities</label>
              <div className="flex flex-wrap gap-2">
                {ETHIOPIAN_CITIES.map((c) => {
                  const active = operatingCities.includes(c.name);
                  return (
                    <button
                      type="button"
                      key={c.name}
                      onClick={() => toggleCity(c.name)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        active
                          ? 'bg-[#075C3B] text-white border-[#075C3B]'
                          : 'bg-[#FAF8F5] dark:bg-[#07130D] border-[#DEECE2] dark:border-[#1A3F2E]'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <label className="flex items-center justify-between p-3.5 rounded-2xl border border-dashed border-[#DEECE2] dark:border-[#1A3F2E] cursor-pointer hover:border-emerald-500">
                <div className="text-xs">
                  <div className="font-bold">Commercial Transport License</div>
                  <div className="text-[#4C725E] dark:text-[#90B8A3]">{licenseDocUrl ? 'Uploaded ✓' : 'PDF, JPG or PNG (Max 5MB)'}</div>
                </div>
                {uploadingField === 'license' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                ) : licenseDocUrl ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Upload className="w-4 h-4 text-[#4C725E]" />
                )}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => handleUploadDoc('license', e.target.files?.[0])}
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-2xl border border-dashed border-[#DEECE2] dark:border-[#1A3F2E] cursor-pointer hover:border-emerald-500">
                <div className="text-xs">
                  <div className="font-bold">Fleet Cargo Insurance</div>
                  <div className="text-[#4C725E] dark:text-[#90B8A3]">{insuranceDocUrl ? 'Uploaded ✓' : 'PDF, JPG or PNG (Max 5MB)'}</div>
                </div>
                {uploadingField === 'insurance' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                ) : insuranceDocUrl ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Upload className="w-4 h-4 text-[#4C725E]" />
                )}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => handleUploadDoc('insurance', e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <div className="border-t border-[#DEECE2] dark:border-[#1A3F2E] pt-5 space-y-4">
            <h2 className="text-base font-bold flex items-center gap-2 text-[#075C3B] dark:text-[#34D399]">
              <Truck className="w-4 h-4" /> Primary Vehicle (Optional Now — Can Add More in Portal)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">Plate Number</label>
                <input
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  placeholder="ET-3-84920-AA"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Vehicle Category</label>
                <select
                  value={vehicleCategory}
                  onChange={(e) => setVehicleCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-sm"
                >
                  {VEHICLE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Payload Capacity (kg)</label>
                <input
                  type="number"
                  value={payloadCapacityKg}
                  onChange={(e) => setPayloadCapacityKg(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Cargo Volume (m³)</label>
                <input
                  type="number"
                  value={usableCargoVolumeM3}
                  onChange={(e) => setUsableCargoVolumeM3(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-sm"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={hasRefrigeration}
                onChange={(e) => setHasRefrigeration(e.target.checked)}
                className="rounded border-[#DEECE2] text-[#075C3B]"
              />
              Equipped with Active Cold-Chain Refrigeration
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-[#075C3B] hover:bg-[#05462D] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Submitting Fleet Application...</span>
              </>
            ) : (
              <>
                <span>Submit for Admin Verification</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </main>
    </div>
  );
}
