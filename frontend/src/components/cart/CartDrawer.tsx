'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { X, ShoppingBag, Plus, Minus, Trash2, ArrowRight, ShieldCheck, CheckCircle2, Truck, AlertCircle, Loader2, RefreshCw, Clock } from 'lucide-react';
import { CartItem, MarketLocation } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { AuthRequiredModal } from '@/components/auth/AuthRequiredModal';
import { buyerApi } from '@/lib/buyerApi';
import { paymentApi } from '@/lib/paymentApi';
import { ETHIOPIAN_CITIES } from '@/lib/logisticsApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';
import { useT } from '@/context/LanguageContext';
import { SmartImage } from '@/components/ui/SmartImage';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  currentLocation?: MarketLocation | null;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  currentLocation,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
}) => {
  const { user, isAuthenticated } = useAuth();
  const t = useT();
  const [checkoutStep, setCheckoutStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');
  const [buyerName, setBuyerName] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CHAPA' | 'CASH_ON_DELIVERY'>('CHAPA');
  const [destinationCity, setDestinationCity] = useState<string>(currentLocation?.name || ETHIOPIAN_CITIES[0]?.name || '');
  const [quoteData, setQuoteData] = useState<any | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [orderRef, setOrderRef] = useState('');
  const [orderStatusResult, setOrderStatusResult] = useState<string>('');
  const [pendingPaymentOrderId, setPendingPaymentOrderId] = useState<string | null>(null);
  const [chapaInitError, setChapaInitError] = useState<string | null>(null);
  const [isRetryingPayment, setIsRetryingPayment] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [roleErrorMessage, setRoleErrorMessage] = useState<string | null>(null);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.fullName && !buyerName) {
      setBuyerName(user.fullName);
    }
  }, [user?.fullName, buyerName]);

  const selectedCityMeta =
    ETHIOPIAN_CITIES.find((c) => c.name.toLowerCase() === destinationCity.toLowerCase()) ||
    ETHIOPIAN_CITIES[0];

  const fetchServerQuote = useCallback(async () => {
    if (!isOpen || items.length === 0) {
      setQuoteData(null);
      setQuoteError(null);
      return;
    }
    setQuoteLoading(true);
    setQuoteError(null);
    try {
      const res = await buyerApi.calculateCheckout(
        items.map((i) => ({ listingId: i.product.id, quantity: i.quantity })),
        undefined,
        {
          destinationCity,
          destinationLat: selectedCityMeta.lat,
          destinationLng: selectedCityMeta.lng,
        }
      );
      setQuoteData(res?.data || null);
    } catch (err: any) {
      setQuoteError(err?.message || t('cart.quoteError'));
      setQuoteData(null);
    } finally {
      setQuoteLoading(false);
    }
  }, [isOpen, items, destinationCity, selectedCityMeta.lat, selectedCityMeta.lng, t]);

  useEffect(() => {
    fetchServerQuote();
  }, [fetchServerQuote]);

  if (!isOpen) return null;

  const subtotal = quoteData?.productSubtotal ?? items.reduce((acc, item) => acc + item.product.price * item.quantity, 0);
  const totalWeightKg = items.reduce((acc, item) => acc + item.quantity, 0);
  const isUnfulfillable = quoteData?.fulfillmentType === 'UNFULFILLABLE' || quoteData?.isFulfillable === false;
  const isBulkFreight = quoteData?.fulfillmentType === 'INTERCITY_BULK';
  const transportBreakdown = quoteData?.transportBreakdown || null;
  const deliveryFee = quoteData?.deliveryFee ?? 0;
  const loadingFee = quoteData?.loadingFee ?? 0;
  const platformFee = quoteData?.platformCommission ?? 0;
  const total = quoteData?.totalAmount ?? (subtotal + deliveryFee + platformFee);

  const handleStartCheckout = () => {
    setRoleErrorMessage(null);
    setOrderError(null);

    // Guest protection: Require authentication before checkout
    if (!isAuthenticated || !user) {
      setShowAuthModal(true);
      return;
    }

    // Role check: Only Buyers (or admins) can create orders
    if (user.role !== 'BUYER' && user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') {
      setRoleErrorMessage(
        t('cart.roleError', { role: user.role })
      );
      return;
    }

    setCheckoutStep('checkout');
  };

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveryAddress.trim()) {
      setOrderError(t('cart.addressRequired'));
      return;
    }

    if (!isAuthenticated || !user) {
      setShowAuthModal(true);
      return;
    }

    setIsSubmittingOrder(true);
    setOrderError(null);

    try {
      // Revalidate and place order through backend API
      const orderPayload = {
        items: items.map((i) => ({
          listingId: i.product.id,
          quantity: i.quantity,
        })),
        deliveryAddress: `${deliveryAddress.trim()}, ${destinationCity}`,
        deliveryLatitude: selectedCityMeta.lat,
        deliveryLongitude: selectedCityMeta.lng,
        destinationCity,
        quotationToken: transportBreakdown?.quotationToken || undefined,
        paymentMethod,
        buyerNotes: deliveryNotes.trim() || undefined,
        idempotencyKey: `order_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      };

      const res = await buyerApi.createOrder(orderPayload);
      const createdOrder = res?.data;
      const generatedRef =
        createdOrder?.orderNumber ||
        `#AGRI-${createdOrder?.id?.slice(-6)?.toUpperCase() || Math.floor(100000 + Math.random() * 900000)}`;
      setOrderRef(generatedRef);
      setOrderStatusResult(createdOrder?.status || 'CONFIRMED');
      setChapaInitError(null);
      setPendingPaymentOrderId(null);

      // Only redirect to Chapa if order is NOT waiting for administrator approval first
      if (paymentMethod === 'CHAPA' && createdOrder?.id && createdOrder?.status !== 'PENDING_APPROVAL') {
        try {
          const returnUrl = `${window.location.origin}/dashboard/buyer?tab=orders&orderId=${encodeURIComponent(createdOrder.id)}`;
          const chapaRes = await paymentApi.initializeChapa(createdOrder.id, returnUrl);
          if (chapaRes.data?.checkoutUrl) {
            onClearCart();
            window.location.href = chapaRes.data.checkoutUrl;
            return;
          }
          // Order exists in DB, clear cart so we don't create duplicate orders; allow retry in place.
          onClearCart();
          setPendingPaymentOrderId(createdOrder.id);
          setChapaInitError(t('cart.chapaNoLink'));
          setCheckoutStep('confirmed');
          return;
        } catch (chapaErr: any) {
          onClearCart();
          setPendingPaymentOrderId(createdOrder.id);
          setChapaInitError(
            chapaErr?.message || t('cart.chapaUnavailable')
          );
          setCheckoutStep('confirmed');
          return;
        }
      }

      setCheckoutStep('confirmed');
      onClearCart();
    } catch (err: any) {
      const friendlyMessage = getHumanReadableErrorMessage(
        err,
        t('cart.orderErrorFallback')
      );
      setOrderError(friendlyMessage);
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleRetryChapaPayment = async () => {
    if (!pendingPaymentOrderId) return;
    setIsRetryingPayment(true);
    setChapaInitError(null);
    try {
      const returnUrl = `${window.location.origin}/dashboard/buyer?tab=orders&orderId=${encodeURIComponent(pendingPaymentOrderId)}`;
      const chapaRes = await paymentApi.initializeChapa(pendingPaymentOrderId, returnUrl);
      if (chapaRes.data?.checkoutUrl) {
        window.location.href = chapaRes.data.checkoutUrl;
        return;
      }
      setChapaInitError(t('cart.chapaRetryNoLink'));
    } catch (err: any) {
      setChapaInitError(err?.message || t('cart.chapaRetryError'));
    } finally {
      setIsRetryingPayment(false);
    }
  };

  const handleReset = () => {
    setCheckoutStep('cart');
    setRoleErrorMessage(null);
    setOrderError(null);
    setChapaInitError(null);
    setPendingPaymentOrderId(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-md bg-[#FAF8F5] dark:bg-[#0B1512] h-full shadow-2xl flex flex-col justify-between border-l border-[#E5EDE4] dark:border-[#1E3A2F] animate-in slide-in-from-right duration-200 text-[#252B26] dark:text-[#E8F7EE]">
        
        {/* Header */}
        <div className="p-5 bg-white dark:bg-[#0E1C17] border-b border-[#E5EDE4] dark:border-[#1E3A2F] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#173F35] dark:text-[#34D399]" />
            <h3 className="font-display font-bold text-lg text-[#173F35] dark:text-[#EDF7F1]">
              {checkoutStep === 'cart' && t('cart.title.cart')}
              {checkoutStep === 'checkout' && t('cart.title.checkout')}
              {checkoutStep === 'confirmed' && (chapaInitError ? t('cart.title.paymentPending') : t('cart.title.confirmed'))}
            </h3>
          </div>
          <button
            onClick={checkoutStep === 'confirmed' ? handleReset : onClose}
            className="p-1.5 rounded-lg text-[#68766C] dark:text-[#88A89A] hover:text-[#173F35] dark:hover:text-[#34D399] hover:bg-[#FAF8F5] dark:hover:bg-[#18352A] transition-colors cursor-pointer"
            aria-label={t('cart.closeAria')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 flex-1 overflow-y-auto">
          {roleErrorMessage && (
            <div className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{roleErrorMessage}</span>
            </div>
          )}

          {checkoutStep === 'cart' && (
            <>
              {items.length === 0 ? (
                <div className="text-center py-16 space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#E5EDE4] dark:bg-[#18352A] text-[#173F35] dark:text-[#34D399] flex items-center justify-center mx-auto">
                    <ShoppingBag className="w-7 h-7" />
                  </div>
                  <div>
                    <h4 className="font-bold text-[#173F35] dark:text-[#EDF7F1]">{t('cart.emptyTitle')}</h4>
                    <p className="text-xs text-[#68766C] dark:text-[#88A89A] mt-1 max-w-xs mx-auto">
                      {t('cart.emptyBody')}
                    </p>
                  </div>
                  <button
                    onClick={onClose}
                    className="px-5 py-2.5 bg-[#173F35] hover:bg-[#103028] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    {t('cart.browse')}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-[#68766C] dark:text-[#88A89A] pb-2 border-b border-[#E5EDE4] dark:border-[#1E3A2F]">
                    <span>{t('cart.itemsNote')}</span>
                    <button
                      onClick={onClearCart}
                      className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      {t('cart.clearAll')}
                    </button>
                  </div>

                  <div className="space-y-3">
                    {items.map((item) => (
                      <div
                        key={item.product.id}
                        className="bg-white dark:bg-[#11221C] p-3.5 rounded-2xl border border-[#E5EDE4] dark:border-[#1E3A2F] flex items-center gap-3 shadow-2xs"
                      >
                        {item.product.image ? (
                          <SmartImage
                            src={item.product.image}
                            alt={item.product.name}
                            width={56}
                            height={56}
                            className="w-14 h-14 rounded-xl object-cover border border-[#E5EDE4] dark:border-[#1E3A2F] shrink-0"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#EEF4F0] dark:bg-[#0D2118] flex items-center justify-center shrink-0">
                            <ShoppingBag className="w-5 h-5 text-[#075C3B]/50 dark:text-[#34D399]/60" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-bold text-[#173F35] dark:text-[#EDF7F1] truncate">
                            {item.product.name}
                          </h4>
                          <div className="text-[11px] text-[#39745A] dark:text-[#34D399] font-medium truncate">
                            {item.product.farmName}
                          </div>
                          <div className="text-xs font-bold text-[#173F35] dark:text-[#F3FAF6] mt-1 tabular-nums">
                            ETB {(item.product.price * item.quantity).toFixed(2)}{' '}
                            <span className="text-[10px] font-normal text-[#68766C] dark:text-[#7A9C8D]">
                              (ETB {item.product.price} / {item.product.unit})
                            </span>
                          </div>
                        </div>

                        {/* Quantity Stepper */}
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <div className="flex items-center border border-[#E5EDE4] dark:border-[#1E3A2F] rounded-lg overflow-hidden bg-[#FAF8F5] dark:bg-[#162D24]">
                            <button
                              onClick={() => onUpdateQuantity(item.product.id, item.quantity - 1)}
                              className="p-1 text-[#68766C] dark:text-[#88A89A] hover:text-[#173F35] dark:hover:text-white cursor-pointer"
                              aria-label={t('cart.decreaseQty')}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2 text-xs font-bold text-[#173F35] dark:text-white tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() => onUpdateQuantity(item.product.id, item.quantity + 1)}
                              className="p-1 text-[#68766C] dark:text-[#88A89A] hover:text-[#173F35] dark:hover:text-white cursor-pointer"
                              aria-label={t('cart.increaseQty')}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <button
                            onClick={() => onRemoveItem(item.product.id)}
                            className="text-[10px] text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 flex items-center gap-0.5 cursor-pointer mt-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t('cart.remove')}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Destination City Selector & Authoritative Route Evaluation */}
                  <div className="p-3 rounded-xl bg-white dark:bg-[#11221C] border border-[#E5EDE4] dark:border-[#1E3A2F] space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-[#173F35] dark:text-[#EDF7F1]">{t('cart.destinationCity')}</label>
                      <button
                        type="button"
                        onClick={fetchServerQuote}
                        className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 cursor-pointer hover:underline"
                      >
                        <RefreshCw className={`w-3 h-3 ${quoteLoading ? 'animate-spin' : ''}`} />
                        {t('cart.refreshQuote')}
                      </button>
                    </div>
                    <select
                      value={destinationCity}
                      onChange={(e) => setDestinationCity(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#E5EDE4] dark:border-[#1E3A2F] bg-[#FAF8F5] dark:bg-[#0B1512] text-xs font-semibold"
                    >
                      {ETHIOPIAN_CITIES.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {isUnfulfillable ? (
                    <div className="p-3.5 rounded-xl text-xs bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800 space-y-1">
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{t('cart.unfulfillable')}</span>
                      </div>
                      <p>{quoteData?.unfulfillableReason}</p>
                      {quoteData?.suggestedAction && (
                        <p className="text-[11px] opacity-90 font-semibold">{quoteData.suggestedAction}</p>
                      )}
                    </div>
                  ) : (
                    <div className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                      isBulkFreight
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800'
                        : 'bg-[#E5EDE4]/60 dark:bg-[#163327] text-[#173F35] dark:text-[#B6E0CC]'
                    }`}>
                      <Truck className={`w-4 h-4 shrink-0 mt-0.5 ${isBulkFreight ? 'text-amber-600' : 'text-[#39745A] dark:text-[#34D399]'}`} />
                      <div className="space-y-0.5">
                        {isBulkFreight ? (
                          <>
                            <div>
                              <strong className="font-bold">{t('cart.intercityFreight')} ({quoteData?.originCity} &rarr; {quoteData?.destinationCity}):</strong> {t('cart.freightSummary', { weight: String(totalWeightKg), distance: String(transportBreakdown?.distanceKm || 0), vehicle: String(transportBreakdown?.vehicleCategory?.replace(/_/g, ' ') || '') })}
                            </div>
                            {quoteData?.requiresAdminApproval && (
                              <div className="text-[11px] font-semibold">{t('cart.requiresApproval')}</div>
                            )}
                            {transportBreakdown?.expiresAt && (
                              <div className="text-[10px] opacity-80 flex items-center gap-1">
                                <Clock className="w-3 h-3" /> {t('cart.quoteValidUntil', { time: new Date(transportBreakdown.expiresAt).toLocaleTimeString(), version: String(transportBreakdown.pricingPolicyVersion) })}
                              </div>
                            )}
                          </>
                        ) : (
                          <span>
                            {t('cart.localCourier', { city: destinationCity })}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {quoteError && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                      {quoteError}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {checkoutStep === 'checkout' && (
            <form onSubmit={handleConfirmOrder} className="space-y-4">
              {orderError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{orderError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-[#173F35] dark:text-[#EDF7F1] mb-1">
                  {t('cart.recipientName')}
                </label>
                <input
                  type="text"
                  required
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder={t('cart.recipientPlaceholder')}
                  className="w-full text-xs p-3 rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-white dark:bg-[#11221C] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-1 focus:ring-[#39745A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#173F35] dark:text-[#EDF7F1] mb-1">
                  {t('cart.streetAddress')}
                </label>
                <input
                  type="text"
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder={t('cart.addressPlaceholder')}
                  className="w-full text-xs p-3 rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-white dark:bg-[#11221C] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-1 focus:ring-[#39745A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#173F35] dark:text-[#EDF7F1] mb-1">
                  {t('cart.deliveryNotes')}
                </label>
                <textarea
                  rows={2}
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder={t('cart.notesPlaceholder')}
                  className="w-full text-xs p-3 rounded-xl border border-[#E5EDE4] dark:border-[#1E3A2F] bg-white dark:bg-[#11221C] text-[#252B26] dark:text-[#F3FAF6] focus:outline-none focus:ring-1 focus:ring-[#39745A]"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#173F35] dark:text-[#EDF7F1]">
                  {t('cart.paymentMethod')}
                </label>
                <div className="grid grid-cols-1 gap-2 text-xs">
                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      paymentMethod === 'CHAPA'
                        ? 'border-[#075C3B] dark:border-[#34D399] bg-emerald-50/50 dark:bg-[#122E21]/60'
                        : 'border-[#E5EDE4] dark:border-[#1E3A2F] bg-white dark:bg-[#11221C]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="drawerPaymentMethod"
                      value="CHAPA"
                      checked={paymentMethod === 'CHAPA'}
                      onChange={() => setPaymentMethod('CHAPA')}
                      className="mt-0.5 text-[#075C3B]"
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#173F35] dark:text-[#EDF7F1]">Chapa Gateway</span>
                        <span className="text-[10px] font-bold text-[#075C3B] dark:text-[#34D399] bg-emerald-100 dark:bg-[#163E2B] px-2 py-0.5 rounded-full">
                          {t('cart.recommended')}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#68766C] dark:text-[#88A89A] mt-0.5">
                        {t('cart.chapaDesc')}
                      </p>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      paymentMethod === 'CASH_ON_DELIVERY'
                        ? 'border-[#075C3B] dark:border-[#34D399] bg-emerald-50/50 dark:bg-[#122E21]/60'
                        : 'border-[#E5EDE4] dark:border-[#1E3A2F] bg-white dark:bg-[#11221C]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="drawerPaymentMethod"
                      value="CASH_ON_DELIVERY"
                      checked={paymentMethod === 'CASH_ON_DELIVERY'}
                      onChange={() => setPaymentMethod('CASH_ON_DELIVERY')}
                      className="mt-0.5 text-[#075C3B]"
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#173F35] dark:text-[#EDF7F1]">{t('cart.cod')}</span>
                      </div>
                      <p className="text-[11px] text-[#68766C] dark:text-[#88A89A] mt-0.5">
                        {t('cart.codDesc')}
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            </form>
          )}

          {checkoutStep === 'confirmed' && (
            <div className="py-8 text-center space-y-5">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto ${
                chapaInitError
                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                  : 'bg-[#E5EDE4] dark:bg-[#18352A] text-[#173F35] dark:text-[#34D399]'
              }`}>
                {chapaInitError ? (
                  <AlertCircle className="w-8 h-8" />
                ) : (
                  <CheckCircle2 className="w-8 h-8 text-[#39745A] dark:text-[#34D399]" />
                )}
              </div>

              <div>
                <span className={`text-xs font-bold uppercase tracking-wider ${
                  chapaInitError ? 'text-amber-600 dark:text-amber-400' : 'text-[#39745A] dark:text-[#34D399]'
                }`}>
                  {chapaInitError
                    ? t('cart.status.paymentPending')
                    : orderStatusResult === 'PENDING_APPROVAL'
                    ? t('cart.status.pendingApproval')
                    : t('cart.status.placed')}
                </span>
                <h4 className="font-display text-2xl font-bold text-[#173F35] dark:text-[#EDF7F1] mt-1">
                  {chapaInitError
                    ? t('cart.headline.paymentPending')
                    : orderStatusResult === 'PENDING_APPROVAL'
                    ? t('cart.headline.pendingApproval')
                    : t('cart.headline.placed')}
                </h4>
                <p className="text-xs text-[#68766C] dark:text-[#88A89A] mt-1">
                  {t('cart.reference')} <strong className="font-mono text-[#173F35] dark:text-[#34D399]">{orderRef}</strong>
                </p>
              </div>

              {chapaInitError && (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-left text-xs text-amber-800 dark:text-amber-300 space-y-3">
                  <p>{chapaInitError}</p>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleRetryChapaPayment}
                      disabled={isRetryingPayment}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#075C3B] hover:bg-[#05452c] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                    >
                      {isRetryingPayment ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <RefreshCw className="w-4 h-4" />
                      )}
                      <span>{isRetryingPayment ? t('cart.openingChapa') : t('cart.retryPayment')}</span>
                    </button>
                    <Link
                      href="/dashboard/buyer?tab=orders"
                      onClick={handleReset}
                      className="w-full py-2 px-4 rounded-xl border border-amber-300 dark:border-amber-700 text-center font-semibold hover:bg-amber-100/50 dark:hover:bg-amber-900/20"
                    >
                      {t('cart.viewInOrders')}
                    </Link>
                  </div>
                </div>
              )}

              <div className="bg-white dark:bg-[#11221C] p-4 rounded-2xl border border-[#E5EDE4] dark:border-[#1E3A2F] text-left space-y-2 text-xs">
                <div className="font-semibold text-[#173F35] dark:text-[#EDF7F1] pb-1 border-b border-[#E5EDE4] dark:border-[#1E3A2F]">
                  {t('cart.timeline')}
                </div>
                <div className="flex items-center gap-2 text-[#252B26] dark:text-[#E8F7EE]">
                  <span className="w-2 h-2 rounded-full bg-[#39745A] dark:bg-[#34D399]" />
                  <span>{t('cart.timeline1')}</span>
                </div>
                <div className="flex items-center gap-2 text-[#68766C] dark:text-[#88A89A]">
                  <span className="w-2 h-2 rounded-full bg-[#E5EDE4] dark:bg-[#1E3A2F]" />
                  <span>{t('cart.timeline2')}</span>
                </div>
                <div className="flex items-center gap-2 text-[#68766C] dark:text-[#88A89A]">
                  <span className="w-2 h-2 rounded-full bg-[#E5EDE4] dark:bg-[#1E3A2F]" />
                  <span>{t('cart.timeline3', { address: deliveryAddress || t('cart.selectedAddress') })}</span>
                </div>
              </div>

              <button
                onClick={handleReset}
                className="w-full py-3 bg-[#173F35] dark:bg-[#10B981] hover:bg-[#103028] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                {t('cart.returnToMarketplace')}
              </button>
            </div>
          )}
        </div>

        {/* Footer / Summary */}
        {checkoutStep !== 'confirmed' && items.length > 0 && (
          <div className="p-5 bg-white dark:bg-[#0E1C17] border-t border-[#E5EDE4] dark:border-[#1E3A2F] space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#68766C] dark:text-[#88A89A]">
                <span>{t('cart.produceTotal')}</span>
                <span className="font-medium text-[#252B26] dark:text-[#EDF7F1] tabular-nums">ETB {subtotal.toFixed(2)}</span>
              </div>
              {isBulkFreight && transportBreakdown ? (
                <>
                  <div className="flex justify-between text-[#68766C] dark:text-[#88A89A]">
                    <span>{t('cart.baseFreight')}</span>
                    <span className="font-medium text-[#252B26] dark:text-[#EDF7F1] tabular-nums">
                      ETB {(Number(transportBreakdown.basePickupFee || 0) + Number(transportBreakdown.distanceCharge || 0) + Number(transportBreakdown.weightCharge || 0)).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#68766C] dark:text-[#88A89A]">
                    <span>{t('cart.loadingCoordination')}</span>
                    <span className="font-medium text-[#252B26] dark:text-[#EDF7F1] tabular-nums">
                      ETB {(Number(loadingFee) + Number(transportBreakdown.platformLogisticsCommission || 0) + Number(transportBreakdown.multiStopSurcharge || 0)).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold text-[#173F35] dark:text-[#34D399]">
                    <span>{t('cart.totalTransport')}</span>
                    <span className="tabular-nums">ETB {Number(deliveryFee).toFixed(2)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-[#68766C] dark:text-[#88A89A]">
                  <span>{t('cart.localCourierFee')}</span>
                  <span className="font-medium text-[#252B26] dark:text-[#EDF7F1] tabular-nums">ETB {Number(deliveryFee).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#68766C] dark:text-[#88A89A]">
                <span>{t('cart.commission')}</span>
                <span className="font-medium text-[#252B26] dark:text-[#EDF7F1] tabular-nums">ETB {Number(platformFee).toFixed(2)}</span>
              </div>
              <div className="pt-2 border-t border-[#E5EDE4] dark:border-[#1E3A2F] flex justify-between font-bold text-[#173F35] dark:text-[#34D399] text-sm">
                <span>{t('cart.totalPayable')}</span>
                <span className="tabular-nums">ETB {Number(total).toFixed(2)}</span>
              </div>
            </div>

            {checkoutStep === 'cart' ? (
              <button
                onClick={handleStartCheckout}
                disabled={isUnfulfillable || quoteLoading}
                className="w-full py-3 bg-[#173F35] hover:bg-[#103028] disabled:opacity-50 dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
              >
                <span>{isUnfulfillable ? t('cart.adjustRoute') : t('cart.proceed')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCheckoutStep('cart')}
                  className="w-1/3 py-3 border border-[#E5EDE4] dark:border-[#1E3A2F] text-xs font-semibold text-[#173F35] dark:text-[#EDF7F1] rounded-xl hover:bg-[#FAF8F5] dark:hover:bg-[#162D24] cursor-pointer"
                >
                  {t('cart.back')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmOrder}
                  disabled={isSubmittingOrder || isUnfulfillable}
                  className="w-2/3 py-3 bg-[#173F35] dark:bg-[#10B981] hover:bg-[#103028] disabled:opacity-60 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  {isSubmittingOrder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t('cart.placing')}</span>
                    </>
                  ) : (
                    <span>{t('cart.placeOrder')}</span>
                  )}
                </button>
              </div>
            )}

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#68766C] dark:text-[#88A89A]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#39745A] dark:text-[#34D399]" />
              <span>{t('cart.guarantee')}</span>
            </div>
          </div>
        )}

      </div>

      <AuthRequiredModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        redirectUrl="/dashboard/buyer?checkout=true"
      />
    </div>
  );
};
