import { useRef, useState } from 'react';
import type { AdminApiPort } from '../admin-api';
import type { AdminFinanceGranularity, AdminFinanceSummary } from '../admin.types';
import styles from './AdminPage.module.css';

function money(value: string): string {
  return /^\d+$/u.test(value) ? new Intl.NumberFormat('vi-VN').format(BigInt(value)) + ' ₫' : 'Không xác định';
}
function monthRange() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const year = Number(parts.find(p => p.type === 'year')?.value);
  const month = Number(parts.find(p => p.type === 'month')?.value);
  return { from: `${year}-${String(month).padStart(2, '0')}-01`,
    to: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10) };
}
export function MembershipFinancePanel({ api }: { api: AdminApiPort }) {
  const [range, setRange] = useState(monthRange);
  const [granularity, setGranularity] = useState<AdminFinanceGranularity>('day');
  const [summary, setSummary] = useState<AdminFinanceSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  async function load() {
    if (!api.getMembershipFinance || busy.current) return;
    setSummary(null);
    setError('');
    const days = (Date.parse(range.to) - Date.parse(range.from)) / 86400000;
    if (!Number.isFinite(days) || days <= 0 || days > (granularity === 'day' ? 366 : 3660)) {
      setError('Khoảng thời gian không hợp lệ.'); return;
    }
    busy.current = true; setLoading(true);
    try {
      const data = await api.getMembershipFinance({ ...range, granularity });
      if (data.scope !== 'RECORDED_MEMBERSHIP_SETTLEMENTS_ONLY' || data.currency !== 'VND' ||
          data.fromInclusive !== range.from || data.toExclusive !== range.to || data.granularity !== granularity) {
        throw new Error('Unexpected report');
      }
      setSummary(data);
    } catch { setError('Không tải được dữ liệu tài chính. Vui lòng thử lại.'); }
    finally { busy.current = false; setLoading(false); }
  }
  return (
    <section className={styles.panel} aria-labelledby='membership-finance-heading'>
      <div className={styles.subheading}><h2 id='membership-finance-heading'>Tài chính thành viên</h2></div>
      <p className={styles.mutedCopy}>Chỉ tổng hợp khoản thu thành viên đã được hệ thống ghi nhận. Không phải doanh thu ròng hay sao kê ngân hàng.</p>
      <form onSubmit={event => { event.preventDefault(); void load(); }}>
        <div className={styles.detailGrid}>
          <label>Từ ngày <input type='date' required value={range.from} disabled={loading} onChange={event => { setSummary(null); setRange({ ...range, from: event.target.value }); }} /></label>
          <label>Đến trước ngày <input type='date' required value={range.to} disabled={loading} onChange={event => { setSummary(null); setRange({ ...range, to: event.target.value }); }} /></label>
          <label>Thống kê theo <select value={granularity} disabled={loading} onChange={event => { setSummary(null); setGranularity(event.target.value as AdminFinanceGranularity); }}>
            <option value='day'>Ngày</option><option value='month'>Tháng</option><option value='year'>Năm</option>
          </select></label>
        </div>
        <button type='submit' className={styles.refreshButton} disabled={loading}>{loading ? 'Đang tải' : 'Xem báo cáo tài chính'}</button>
      </form>
      {error && <p role='alert'>{error}</p>}
      {summary && <>
        <dl className={styles.detailGrid}>
          <div><dt>Tổng thu đã ghi nhận</dt><dd>{money(summary.totals.settledMinor)}</dd></div>
          <div><dt>Đã cấp quyền</dt><dd>{money(summary.totals.fulfilledMinor)}</dd></div>
          <div><dt>Chưa cấp quyền</dt><dd>{money(summary.totals.unfulfilledMinor)}</dd></div>
          <div><dt>Chi phí, hoàn tiền và doanh thu ròng</dt><dd>Chưa có dữ liệu kế toán</dd></div>
        </dl>
        {summary.buckets.length === 0 ? <p role='status'>Không có khoản thu ghi nhận trong kỳ.</p> :
          <div className={styles.tableWrap}>
            <table className={styles.reportTable}>
              <caption>Khoản thu ghi nhận theo kỳ (giờ Việt Nam)</caption>
              <thead><tr><th scope='col'>Kỳ</th><th scope='col'>Số giao dịch</th><th scope='col'>Tổng thu</th><th scope='col'>Chưa cấp quyền</th></tr></thead>
              <tbody>{summary.buckets.map(bucket => <tr key={bucket.period}><td>{bucket.period}</td><td>{bucket.settledCount}</td><td>{money(bucket.settledMinor)}</td><td>{money(bucket.unfulfilledMinor)}</td></tr>)}</tbody>
            </table>
          </div>}
      </>}
    </section>
  );
}
