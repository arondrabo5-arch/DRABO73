/**
 * DRABO73 VIP PRONOS V4.0.0 - Lanceur de compatibilité Production
 * Garantit que server.ts est réellement exécuté même si Render lance `node server.js`.
 */

process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.DRABO_USE_DIST = 'true';
process.env.DRABO_LAUNCHER = 'server.js';

try {
  await import('./server.ts');
} catch (nativeErr) {
  try {
    await import('tsx/esm');
    await import('./server.ts');
  } catch (tsxErr) {
    console.error('[DRABO73 VIP PRONOS] Échec démarrage server.ts :', nativeErr, tsxErr);
    process.exit(1);
  }
}
