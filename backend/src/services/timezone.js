import { DateTime } from 'luxon';

export const BOGOTA_TZ = 'America/Bogota';

export function nowBogota() {
  return DateTime.now().setZone(BOGOTA_TZ);
}

export function toBogotaSql(dt) {
  return dt.setZone(BOGOTA_TZ).toFormat('yyyy-LL-dd HH:mm:ss');
}

/**
 * Calcula fecha y hora de vencimiento en America/Bogota.
 * Diferencia entre días exactos y meses calendario.
 */
export function calculateExpiration(startsAt, durationType, durationValue) {
  const start =
    startsAt instanceof DateTime
      ? startsAt.setZone(BOGOTA_TZ)
      : DateTime.fromJSDate(new Date(startsAt)).setZone(BOGOTA_TZ);

  const val = Number(durationValue);
  if (!Number.isFinite(val) || val <= 0) {
    throw new Error('La duración debe ser un número positivo.');
  }

  const end = durationType === 'months' ? start.plus({ months: val }) : start.plus({ days: val });
  return {
    startsAtSql: toBogotaSql(start),
    endsAtSql: toBogotaSql(end),
    startsAt: start,
    endsAt: end
  };
}

/**
 * Evalúa estado visual (VERDE, AMARILLO, ROJO), días restantes y progreso.
 */
export function evaluateMembershipStatus(startsAtInput, endsAtInput, currentStatus, nowInput = nowBogota()) {
  if (currentStatus === 'pending_payment' || currentStatus === 'cancelled') {
    return {
      status: currentStatus,
      color: currentStatus === 'cancelled' ? 'red' : 'yellow',
      daysRemaining: 0,
      progressPercent: 0
    };
  }

  const now = nowInput.setZone(BOGOTA_TZ);
  const start = DateTime.fromJSDate(new Date(startsAtInput)).setZone(BOGOTA_TZ);
  const end = DateTime.fromJSDate(new Date(endsAtInput)).setZone(BOGOTA_TZ);

  const diffMs = end.toMillis() - now.toMillis();
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  const totalMs = Math.max(1, end.toMillis() - start.toMillis());
  const elapsedMs = Math.min(totalMs, Math.max(0, now.toMillis() - start.toMillis()));
  const progressPercent = Math.round((elapsedMs / totalMs) * 100);

  if (diffMs <= 0) {
    return { status: 'expired', color: 'red', daysRemaining: 0, progressPercent: 100 };
  }
  if (daysRemaining <= 3) {
    return { status: 'expiring_soon', color: 'yellow', daysRemaining, progressPercent };
  }
  return { status: 'active', color: 'green', daysRemaining, progressPercent };
}

/**
 * Clasifica la inactividad de una cuenta según su último inicio de sesión.
 */
export function evaluateInactivity(lastLoginAt, nowInput = nowBogota()) {
  if (!lastLoginAt) {
    return {
      daysSinceLogin: null,
      classification: 'never',
      label: 'NUNCA HA INICIADO SESIÓN',
      color: 'gray'
    };
  }

  const now = nowInput.setZone(BOGOTA_TZ);
  const last = DateTime.fromJSDate(new Date(lastLoginAt)).setZone(BOGOTA_TZ);
  const daysSinceLogin = Math.max(0, Math.floor(now.diff(last, 'days').days));

  if (daysSinceLogin <= 7) {
    return { daysSinceLogin, classification: 'active', label: 'ACTIVO', color: 'green' };
  }
  if (daysSinceLogin <= 15) {
    return { daysSinceLogin, classification: 'low', label: 'POCA ACTIVIDAD', color: 'yellow' };
  }
  if (daysSinceLogin <= 30) {
    return { daysSinceLogin, classification: 'inactive', label: 'INACTIVO', color: 'orange' };
  }
  return { daysSinceLogin, classification: 'very_inactive', label: 'MUY INACTIVO', color: 'red' };
}
