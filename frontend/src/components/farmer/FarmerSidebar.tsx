'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AgriMarketLogo } from '@/components/brand/AgriMarketLogo';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  DollarSign,
  User,
  Star,
  MessageSquare,
  Settings,
  Headphones,
  LogOut,
  X,
} from 'lucide-react';
import { logout } from '@/lib/auth';
import { farmerApi } from '@/lib/farmerApi';
import { SupportAssistant } from '@/components/support/SupportAssistant';

export interface FarmerNavItem {
  id: string;
  label: string;
  href: string;
  icon: React.ElementType;
}

export const FARMER_NAV_ITEMS: FarmerNavItem[] = [
  { id: 'dashboard',  label: 'Overview',      href: '/dashboard/farmer',            icon: LayoutDashboard },
  { id: 'products',   label: 'My Products',   href: '/dashboard/farmer/products',   icon: Package },
  { id: 'orders',     label: 'Orders',        href: '/dashboard/farmer/orders',     icon: ShoppingCart },
  { id: 'deliveries', label: 'Deliveries',    href: '/dashboard/farmer/deliveries', icon: Truck },
  { id: 'earnings',   label: 'Earnings',      href: '/dashboard/farmer/earnings',   icon: DollarSign },
  { id: 'profile',    label: 'Farm Profile',  href: '/dashboard/farmer/profile',    icon: User },
  { id: 'reviews',    label: 'Reviews',       href: '/dashboard/farmer/reviews',    icon: Star },
  { id: 'messages',   label: 'Messages',      href: '/dashboard/farmer/messages',   icon: MessageSquare },
  { id: 'settings',   label: 'Settings',      href: '/dashboard/farmer/settings',   icon: Settings },
];

interface FarmerSidebarProps {
  activePage?: string;
  onNavigate?: (page: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
}

export default function FarmerSidebar({
  activePage,
  onNavigate,
  isOpen = false,
  onClose,
}: FarmerSidebarProps) {
  const pathname = usePathname();
  const [supportOpen, setSupportOpen] = useState(false);

  const SidebarBody = () => (
    <div className="flex flex-col h-full bg-[#003D31] text-white">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-[#064E3F] flex items-center justify-between">
        <AgriMarketLogo href="/" subtitle="Farmer Portal" />
        {onClose && (
          <button
            onClick={onClose}
            className="lg:hidden text-white/70 hover:text-white cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Navigation Items */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {FARMER_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            activePage === item.id ||
            pathname === item.href ||
            (item.id !== 'dashboard' && pathname?.startsWith(item.href));

          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => {
                if (onNavigate) onNavigate(item.id);
                if (onClose) onClose();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#027A5B] text-white shadow-sm'
                  : 'text-[#A2C2B5] hover:bg-[#054E3F] hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[#8AA899]'}`} />
                <span>{item.label}</span>
              </div>
            </Link>
          );
        })}
      </nav>

      {/* Need Help Card & Logout */}
      <div className="p-3.5 border-t border-[#064E3F] space-y-2.5">
        <div className="bg-[#085441] rounded-2xl p-3.5 border border-[#0D6B53]">
          <p className="text-[11px] font-bold text-white mb-2">Need Help?</p>
          <button
            type="button"
            onClick={() => {
              if (onClose) onClose();
              setSupportOpen(true);
            }}
            className="w-full py-2 px-3 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs text-center"
          >
            <Headphones className="w-3.5 h-3.5 text-emerald-300" />
            <span>Contact Support</span>
          </button>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold text-rose-200 hover:bg-rose-950/50 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky/Fixed Sidebar (sticks and does not scroll with dashboard) */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:left-0 lg:top-0 lg:bottom-0 lg:w-60 lg:z-30 shadow-[4px_0_24px_rgba(0,0,0,0.06)]">
        <SidebarBody />
      </aside>

      {/* Mobile Drawer */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <div className="relative w-64 max-w-full h-full z-10">
            <SidebarBody />
          </div>
          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/90 dark:bg-[#003D31] text-slate-800 dark:text-white flex items-center justify-center shadow-md cursor-pointer z-20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {supportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#0D2118] rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-[#E3EDE6] dark:border-[#1E4130] text-slate-800 dark:text-[#EEFAF3]">
            <div className="px-6 py-4 bg-[#003D31] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Headphones className="w-5 h-5 text-emerald-300" />
                <h3 className="text-sm font-bold">Farmer Support Desk</h3>
              </div>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 text-xs">
              <SupportAssistant
                role="farmer"
                title="Farmer Support Desk"
                onSubmitTicket={async ({ subject, message }) => {
                  await farmerApi.submitSupportTicket({ subject, message });
                }}
                maxHeightClass="max-h-64"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
