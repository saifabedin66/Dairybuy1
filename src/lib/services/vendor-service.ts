/**
 * Dairybuy Phase 4 Vendor Service
 * Implements confirmed vendor approvals, cow/buffalo mapping, and pricing availability.
 * Authority: Section 2 (Confirmed Vendors), Section 3 (Confirmed Milk Pricing),
 *            and Section 4 (Canteen Milk Pricing) of Handover.
 */

import { MilkType } from '@/lib/supabase/types';

export type ApprovedVendorId =
  | 'healthy-haryana'
  | 'vip-pure'
  | 'ghosh-dairy';

export type CanteenVendorId = 'canteen-milk-centre';

export type VendorId = ApprovedVendorId | CanteenVendorId;

export type MilkPackSize = '500 ml' | '1 L';

export type VendorMilkPriceRecord = {
  vendorId: VendorId;
  milkType: MilkType;
  packSize: MilkPackSize;
  unitQuantityLitres: 0.5 | 1.0;
  pricePerDeliveryPaise: number; // CSV milk selling price excluding its delivery component
  plan7DayPaise: number;
  plan30DayPaise: number;
  deliveryFeePaise: number; // CSV delivery component for this selected pack
  totalCustomerPerDeliveryPaise: number;
};

export type VendorDetails = {
  id: VendorId;
  name: string;
  code: string;
  vendorType: 'milk_vendor' | 'canteen_vendor';
  isApproved: boolean;
  orderingEnabled: boolean;
  suppliesCow: boolean;
  suppliesBuffalo: boolean;
  pricingStatus: 'confirmed' | 'pending_owner_prices';
  description: string;
};

/**
 * Confirmed Approved Milk Vendors:
 * 1. Healthy Haryana Milk Centre
 * 2. VIP Pure Milk
 * 3. Ghosh Dairy
 * Plus Canteen Milk Centre (single vendor canteen arrangement).
 */
export const APPROVED_VENDORS: readonly VendorDetails[] = [
  {
    id: 'healthy-haryana',
    name: 'Healthy Haryana Milk Centre',
    code: 'HHMC',
    vendorType: 'milk_vendor',
    isApproved: true,
    orderingEnabled: true,
    suppliesCow: true,
    suppliesBuffalo: true,
    pricingStatus: 'confirmed',
    description: 'Approved Dairybuy milk vendor. Complete workbook pricing confirmed. Cow & buffalo prices are intentionally equal.',
  },
  {
    id: 'vip-pure',
    name: 'VIP Pure Milk',
    code: 'VPM',
    vendorType: 'milk_vendor',
    isApproved: true,
    orderingEnabled: true,
    suppliesCow: true,
    suppliesBuffalo: true,
    pricingStatus: 'confirmed',
    description: 'Approved Dairybuy milk vendor. Complete workbook pricing confirmed. Buffalo prices differ from cow.',
  },
  {
    id: 'ghosh-dairy',
    name: 'Ghosh Dairy',
    code: 'GD',
    vendorType: 'milk_vendor',
    isApproved: true,
    orderingEnabled: true,
    suppliesCow: true,
    suppliesBuffalo: true,
    pricingStatus: 'confirmed',
    description: 'Approved Dairybuy milk vendor. Complete workbook pricing confirmed. Buffalo prices differ from cow.',
  },
  {
    id: 'canteen-milk-centre',
    name: 'Canteen Milk Centre',
    code: 'CMC',
    vendorType: 'canteen_vendor',
    isApproved: true,
    orderingEnabled: true,
    suppliesCow: false,
    suppliesBuffalo: false,
    pricingStatus: 'confirmed',
    description: 'Special single-vendor canteen milk arrangement. Budget pricing confirmed.',
  },
] as const;

/**
 * Exact workbook milk pricing in integer paise.
 * App applies these prices to both one-time orders and subscriptions.
 */
export const CONFIRMED_MILK_PRICING: readonly VendorMilkPriceRecord[] = [
  { vendorId: 'healthy-haryana', milkType: 'cow', packSize: '500 ml', unitQuantityLitres: 0.5, pricePerDeliveryPaise: 4100, plan7DayPaise: 28700, plan30DayPaise: 123000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 4100 },
  { vendorId: 'healthy-haryana', milkType: 'cow', packSize: '1 L', unitQuantityLitres: 1.0, pricePerDeliveryPaise: 7800, plan7DayPaise: 54600, plan30DayPaise: 234000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 7800 },
  { vendorId: 'healthy-haryana', milkType: 'buffalo', packSize: '500 ml', unitQuantityLitres: 0.5, pricePerDeliveryPaise: 4100, plan7DayPaise: 28700, plan30DayPaise: 123000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 4100 },
  { vendorId: 'healthy-haryana', milkType: 'buffalo', packSize: '1 L', unitQuantityLitres: 1.0, pricePerDeliveryPaise: 7800, plan7DayPaise: 54600, plan30DayPaise: 234000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 7800 },
  { vendorId: 'vip-pure', milkType: 'cow', packSize: '500 ml', unitQuantityLitres: 0.5, pricePerDeliveryPaise: 4800, plan7DayPaise: 33600, plan30DayPaise: 144000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 4800 },
  { vendorId: 'vip-pure', milkType: 'cow', packSize: '1 L', unitQuantityLitres: 1.0, pricePerDeliveryPaise: 9200, plan7DayPaise: 64400, plan30DayPaise: 276000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 9200 },
  { vendorId: 'vip-pure', milkType: 'buffalo', packSize: '500 ml', unitQuantityLitres: 0.5, pricePerDeliveryPaise: 4800, plan7DayPaise: 33600, plan30DayPaise: 144000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 4800 },
  { vendorId: 'vip-pure', milkType: 'buffalo', packSize: '1 L', unitQuantityLitres: 1.0, pricePerDeliveryPaise: 9200, plan7DayPaise: 64400, plan30DayPaise: 276000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 9200 },
  { vendorId: 'ghosh-dairy', milkType: 'cow', packSize: '500 ml', unitQuantityLitres: 0.5, pricePerDeliveryPaise: 5300, plan7DayPaise: 37100, plan30DayPaise: 159000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 5300 },
  { vendorId: 'ghosh-dairy', milkType: 'cow', packSize: '1 L', unitQuantityLitres: 1.0, pricePerDeliveryPaise: 10000, plan7DayPaise: 70000, plan30DayPaise: 300000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 10000 },
  { vendorId: 'ghosh-dairy', milkType: 'buffalo', packSize: '500 ml', unitQuantityLitres: 0.5, pricePerDeliveryPaise: 5800, plan7DayPaise: 40600, plan30DayPaise: 174000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 5800 },
  { vendorId: 'ghosh-dairy', milkType: 'buffalo', packSize: '1 L', unitQuantityLitres: 1.0, pricePerDeliveryPaise: 11300, plan7DayPaise: 79100, plan30DayPaise: 339000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 11300 },
  { vendorId: 'canteen-milk-centre', milkType: 'canteen', packSize: '500 ml', unitQuantityLitres: 0.5, pricePerDeliveryPaise: 2900, plan7DayPaise: 20300, plan30DayPaise: 87000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 2900 },
  { vendorId: 'canteen-milk-centre', milkType: 'canteen', packSize: '1 L', unitQuantityLitres: 1.0, pricePerDeliveryPaise: 5000, plan7DayPaise: 35000, plan30DayPaise: 150000, deliveryFeePaise: 0, totalCustomerPerDeliveryPaise: 5000 },
];

export function findVendor(vendorId: string): VendorDetails | undefined {
  return APPROVED_VENDORS.find((v) => v.id === vendorId);
}

export function isVendorApproved(vendorId: string): boolean {
  const vendor = findVendor(vendorId);
  return Boolean(vendor && vendor.isApproved);
}

export function isVendorOrderable(vendorId: string): boolean {
  const vendor = findVendor(vendorId);
  return Boolean(vendor && vendor.isApproved && vendor.orderingEnabled);
}

export function getVendorMilkPrice(
  vendorId: string,
  milkType: MilkType,
  packSize: MilkPackSize,
): VendorMilkPriceRecord | undefined {
  return CONFIRMED_MILK_PRICING.find(
    (p) =>
      p.vendorId === vendorId &&
      p.milkType === milkType &&
      p.packSize === packSize,
  );
}

export function getApprovedMilkVendors(): readonly VendorDetails[] {
  return APPROVED_VENDORS.filter((v) => v.vendorType === 'milk_vendor');
}

export function getCanteenVendor(): VendorDetails {
  const canteen = APPROVED_VENDORS.find((v) => v.id === 'canteen-milk-centre');
  if (!canteen) {
    throw new Error('Canteen Milk Centre vendor not found');
  }
  return canteen;
}
