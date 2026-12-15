import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, Badge } from '../../components/ui/Surface';
import type { MembershipApi } from './membership-api';
import type { MembershipOrderHistory } from './membership.types';
import { formatMembershipAmount, formatMembershipDate, formatMembershipPeriod, membershipOrderStatusLabel } from './membership.utils';
import styles from './MembershipOrderHistoryPanel.module.css';

export function MembershipOrderHistoryPanel({ api }: { api: Pick<MembershipApi, 'listOrders'> }) {
  const [history, setHistory] = useState<MembershipOrderHistory | null>(null);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function load(nextOffset: number) {
    if (loading) return;
    setLoading(true);
    setError(false);
    try {
      const page = await api.listOrders(20, nextOffset);
      setHistory(page);
      setOffset(nextOffset);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className={styles.card}>
      <div className={styles.heading}>
        <div>
          <h3>Lịch sử đơn hàng</h3>
          <p>Kiểm tra các đơn hàng của tài khoản và mở lại chi tiết thanh toán.</p>
        </div>
        <Button variant='secondary' loading={loading} onClick={() => void load(0)}>
          {history ? 'Làm mới lịch sử' : 'Xem lịch sử'}
        </Button>
      </div>
      {error ? <p role='alert'>Chưa tải được lịch sử đơn hàng. Vui lòng thử lại.</p> : null}
      {history ? (
        <>
          {history.items.length === 0 ? <p role='status'>Chưa có đơn hàng.</p> : (
            <ul className={styles.list} aria-label='Các đơn hàng của bạn'>
              {history.items.map((item) => (
                <li key={item.id} className={styles.item}>
                  <div>
                    <strong>{item.product.displayName}</strong>
                    <small>{formatMembershipDate(item.createdAt) ?? 'Ngày chưa xác định'} · {formatMembershipPeriod(item.price.periodUnit, item.price.periodCount)}</small>
                  </div>
                  <span>{formatMembershipAmount(item.price.amountMinor, item.price.currency) ?? 'Chưa xác định'}</span>
                  <Badge tone={item.status === 'PAID' ? 'success' : item.status === 'FAILED' ? 'danger' : 'neutral'}>{membershipOrderStatusLabel(item.status)}</Badge>
                  <Link to={`/membership/checkout/${encodeURIComponent(item.id)}`}>Chi tiết</Link>
                </li>
              ))}
            </ul>
          )}
          <div className={styles.actions}>
            <Button variant='secondary' disabled={loading || offset === 0} onClick={() => void load(Math.max(0, offset - 20))}>Trang trước</Button>
            <Button variant='secondary' disabled={loading || history.nextOffset === null} onClick={() => {
              if (history.nextOffset !== null) void load(history.nextOffset);
            }}>Trang sau</Button>
          </div>
        </>
      ) : null}
    </Card>
  );
}
