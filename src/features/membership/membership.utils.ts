import type { MembershipCapabilityProjection, MembershipCatalogPlan, MembershipCheckoutOrder, MembershipProjectionStatus } from './membership.types';

export function formatMembershipAmount(amountMinor: string, currency: 'VND'): string | null {
  if (!/^\d+$/u.test(amountMinor)) return null;
  try {
    const amount = BigInt(amountMinor);
    if (amount <= 0n || amount > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(Number(amount));
  } catch {
    return null;
  }
}

export function formatMembershipPeriod(unit: 'MONTH' | 'YEAR', count: number): string | null {
  if (!Number.isSafeInteger(count) || count < 1) return null;
  return `${count} ${unit === 'YEAR' ? 'năm' : 'tháng'}`;
}

export function formatMembershipDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

export function membershipStatusLabel(status: MembershipProjectionStatus): string {
  switch (status) {
    case 'ACTIVE': return 'Đang hoạt động';
    case 'SCHEDULED': return 'Đã lên lịch';
    case 'EXPIRED': return 'Đã hết hạn';
    case 'CANCELLED': return 'Đã hủy';
    case 'REVOKED': return 'Đã thu hồi';
    case 'DEFAULT_FREE': return 'Free';
  }
}

export function canRenewMembership(capabilities: MembershipCapabilityProjection | null, plan: MembershipCatalogPlan): boolean {
  return capabilities !== null &&
    capabilities.membership.status === 'ACTIVE' &&
    capabilities.membership.source === 'PURCHASE' &&
    capabilities.membership.endsAt !== null &&
    Date.parse(capabilities.membership.endsAt) > Date.parse(capabilities.evaluatedAt) &&
    capabilities.plan.productCode === plan.productCode &&
    capabilities.plan.version === plan.planVersion;
}

export function membershipOrderStatusLabel(status: MembershipCheckoutOrder['status']): string {
  switch (status) {
    case 'PENDING_PAYMENT': return 'Chờ thanh toán';
    case 'PAID': return 'Đã thanh toán';
    case 'FAILED': return 'Thanh toán thất bại';
    case 'CANCELLED': return 'Đã hủy';
  }
}
