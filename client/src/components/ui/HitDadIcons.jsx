import pitchLinesSvg from '../../assets/figma/pitch-lines.svg';
import { Link } from 'react-router-dom';
import calendarWhiteSvg from '../../assets/figma/calendar-white.svg';
import calendarNavSvg from '../../assets/figma/calendar-nav.svg';
import clockBlueSvg from '../../assets/figma/clock-blue.svg';
import pinDarkSvg from '../../assets/figma/pin-dark.svg';
import pinBlueSvg from '../../assets/figma/pin-blue.svg';
import peopleBlueSvg from '../../assets/figma/people-blue.svg';
import shieldSvg from '../../assets/figma/shield.svg';
import shieldActiveSvg from '../../assets/figma/shield-active.svg';
import userSvg from '../../assets/figma/user.svg';
import userActiveSvg from '../../assets/figma/user-active.svg';
import bellSvg from '../../assets/figma/bell.svg';
import backSvg from '../../assets/figma/back.svg';
import phoneSvg from '../../assets/figma/phone.svg';
import cardSvg from '../../assets/figma/card.svg';
import userBlueSvg from '../../assets/figma/user-blue.svg';
import mailSvg from '../../assets/figma/mail.svg';
import lockSvg from '../../assets/figma/lock.svg';
import qrIconSvg from '../../assets/figma/qr-icon.svg';
import logoutSvg from '../../assets/figma/logout.svg';
import copySvg from '../../assets/figma/copy.svg';
import plusBlueSvg from '../../assets/figma/plus-blue.svg';
import plusWhiteSvg from '../../assets/figma/plus-white.svg';
import chevronDownSvg from '../../assets/figma/chevron-down.svg';
import chevronRightSvg from '../../assets/figma/chevron-right.svg';
import chevronRightNavySvg from '../../assets/figma/chevron-right-navy.svg';
import closeNavySvg from '../../assets/figma/close-navy.svg';

export const FIGMA_ASSETS = {
  crest: '/logo.svg',
  pitchLines: pitchLinesSvg,
  calendarWhite: calendarWhiteSvg,
  calendarNav: calendarNavSvg,
  clockBlue: clockBlueSvg,
  pinDark: pinDarkSvg,
  pinBlue: pinBlueSvg,
  peopleBlue: peopleBlueSvg,
  shield: shieldSvg,
  shieldActive: shieldActiveSvg,
  user: userSvg,
  userActive: userActiveSvg,
  bell: bellSvg,
  back: backSvg,
  phone: phoneSvg,
  card: cardSvg,
  userBlue: userBlueSvg,
  mail: mailSvg,
  lock: lockSvg,
  qrIcon: qrIconSvg,
  logout: logoutSvg,
  copy: copySvg,
  plusBlue: plusBlueSvg,
  plusWhite: plusWhiteSvg,
  chevronDown: chevronDownSvg,
  chevronRight: chevronRightSvg,
  chevronRightNavy: chevronRightNavySvg,
  closeNavy: closeNavySvg,
};

/**
 * Official CSE HitDad Football Club crest (`/logo.svg`).
 */
export function HitDadCrest({ size = 40, className = '', alt = 'CSE HitDad' }) {
  return (
    <img
      src="/logo.svg"
      width={size}
      height={size}
      alt={alt}
      className={`hd-crest-logo ${className}`.trim()}
    />
  );
}

/**
 * Pitch lines overlay anchored to the right of royal-blue HitDad heroes without distorting circles.
 */
export function PitchLinesOverlay({ className = '' }) {
  return (
    <div className={`hd-pitch-lines ${className}`.trim()} aria-hidden="true">
      <svg
        width="390"
        height="300"
        viewBox="0 0 390 300"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMaxYMid slice"
      >
        <g opacity="0.16">
          <path d="M300 0V300" stroke="white" strokeWidth="2" />
          <circle cx="300" cy="150" r="70" stroke="white" strokeWidth="2" />
          <circle cx="300" cy="150" r="4" fill="white" />
        </g>
      </svg>
    </div>
  );
}

/**
 * HitDad Tier Badge matching Figma's `HD/Tier badge` variants (S, A, B, C, D, or unranked fallback).
 */
export function HitDadTierBadge({ tier, prefix = '', fallback = 'Mới', className = '', title }) {
  const normalized = tier ? String(tier).trim().toUpperCase() : '';
  const validTier = ['S', 'A', 'B', 'C', 'D'].includes(normalized) ? normalized : '';
  const variant = validTier
    ? `hd-tier-${validTier.toLowerCase()} tier-${validTier.toLowerCase()}`
    : 'hd-tier-new tier-none';

  return (
    <span
      className={`ui-badge badge hd-tier-badge member-tier-badge ${variant} ${className}`.trim()}
      title={title || (validTier ? `Tier ${validTier}` : 'Thành viên mới / chưa phân hạng')}
    >
      {validTier ? `${prefix}${validTier}` : fallback}
    </span>
  );
}

/**
 * Unified user/player circular avatar with photo and initial fallback.
 */
export function HitDadAvatar({
  as: Tag = 'span',
  src,
  name,
  size,
  className = '',
  imgClassName = '',
  fallback = '?',
  children,
  style,
  ...props
}) {
  const initial = name ? String(name).trim()[0]?.toUpperCase() : fallback;
  const mergedStyle = size ? { width: size, height: size, ...style } : style;

  return (
    <Tag
      className={`hd-avatar ${className}`.trim()}
      style={mergedStyle}
      {...props}
    >
      {src ? (
        <img
          src={src}
          alt={name || ''}
          className={`hd-avatar-img ${imgClassName}`.trim()}
        />
      ) : (
        initial || fallback
      )}
      {children}
    </Tag>
  );
}

/**
 * Shared HitDad Cobalt Hero Banner with PitchLinesOverlay, title, subtitle, and optional action slot.
 */
export function HitDadHero({
  title,
  subtitle,
  eyebrow,
  actions,
  topContent,
  className = '',
  contentClassName = '',
  titleClassName = 'page-title',
  subtitleClassName = 'page-subtitle',
  children,
}) {
  return (
    <div className={`hd-hero ${className}`.trim()}>
      <PitchLinesOverlay />
      <div className={`hd-hero-inner ${contentClassName}`.trim()}>
        {topContent}
        <div className="hd-hero-main">
          <div className="hd-hero-copy">
            {eyebrow && <span className="hd-hero-eyebrow">{eyebrow}</span>}
            {title && <h1 className={titleClassName}>{title}</h1>}
            {subtitle && <p className={subtitleClassName}>{subtitle}</p>}
          </div>
          {actions && <div className="hd-hero-actions">{actions}</div>}
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Shared HitDad Auth Card Hero Header with HitDadCrest & PitchLinesOverlay.
 */
export function HitDadAuthHeader({ title, subtitle, className = '' }) {
  return (
    <div className={`auth-header hd-hero ${className}`.trim()}>
      <PitchLinesOverlay />
      <div className="hd-hero-inner">
        <HitDadCrest size={68} className="auth-logo-img" alt="CSE HitDad" />
        <h1 className="auth-title">{title}</h1>
        {subtitle && <p className="auth-subtitle">{subtitle}</p>}
      </div>
    </div>
  );
}

/**
 * Shared Stat Card displaying numeric metric in Barlow Condensed and label in Be Vietnam Pro.
 */
export function HitDadStatCard({
  value,
  label,
  className = '',
  valueClassName = '',
  labelClassName = '',
  asCard = true,
}) {
  const cardClass = asCard ? 'ui-card' : '';
  return (
    <div className={`${cardClass} hd-stat-card ${className}`.trim()}>
      <span className={`hd-stat-number ${valueClassName}`.trim()}>{value}</span>
      <span className={`hd-stat-label ${labelClassName}`.trim()}>{label}</span>
    </div>
  );
}

/**
 * Shared Figma DateBlock (`DD` / `THG MM`) for session rows and featured cards.
 */
export function HitDadDateBlock({ day, month, compact = false, className = '' }) {
  return (
    <div className={`hd-date-block ${compact ? 'compact' : ''} ${className}`.trim()} aria-hidden="true">
      <span className="hd-date-day">{day}</span>
      <span className="hd-date-month">{month}</span>
    </div>
  );
}

/**
 * Shared Figma Progress Meter for participant headcount bars.
 */
export function HitDadMeter({ value = 0, max = 100, isFull = false, className = '' }) {
  const pct = Math.min(100, Math.max(0, max > 0 ? (value / max) * 100 : 0));
  return (
    <div
      className={`hd-meter ${className}`.trim()}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <div
        className={`hd-meter-fill ${isFull ? 'is-full' : ''}`.trim()}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/**
 * Shared Cobalt Modal Header with optional badge, icon, actions, and accessible close control.
 */
export function HitDadModalHeader({
  badge,
  badgeClassName = '',
  title,
  subtitle,
  icon,
  actions,
  onClose,
  closeDisabled = false,
  closeId,
  closeClassName = '',
  className = '',
  titleClassName = '',
  subtitleClassName = '',
  titleAs: TitleTag = 'h2',
}) {
  return (
    <div className={`hd-modal-header ${className}`.trim()}>
      <div className="hd-modal-header-main">
        {icon}
        <div className="hd-modal-header-copy">
          {badge && (
            <span className={`hd-modal-badge ${badgeClassName}`.trim()}>
              {badge}
            </span>
          )}
          {title && (
            <TitleTag className={`hd-modal-title ${titleClassName}`.trim()}>
              {title}
            </TitleTag>
          )}
          {subtitle && (
            <p className={`hd-modal-subtitle ${subtitleClassName}`.trim()}>
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {(actions || onClose) && (
        <div className="hd-modal-actions">
          {actions}
          {onClose && (
            <button
              type="button"
              className={`ui-button hd-modal-close modal-close-btn ${closeClassName}`.trim()}
              onClick={onClose}
              disabled={closeDisabled}
              id={closeId}
              aria-label="Đóng"
              title="Đóng"
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Shared read-only Guest / Pending Approval status banner matching mobile UI.
 */
export function HitDadGuestBanner({ isPendingApproval = false, className = '' }) {
  return (
    <div className={`hd-guest-banner ${className}`.trim()} role="status">
      <div className="hd-guest-banner-info">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span>
          {isPendingApproval
            ? 'Chế độ Khách · Tài khoản đang chờ Admin duyệt'
            : 'Bạn đang xem ở chế độ Khách (chỉ xem)'}
        </span>
      </div>
      <Link
        to={isPendingApproval ? '/profile' : '/login'}
        className="hd-guest-banner-btn"
      >
        {isPendingApproval ? 'Kiểm tra' : 'Đăng nhập'}
      </Link>
    </div>
  );
}
