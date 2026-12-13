// Administrator accounts may use phone QR sign-in for the regular app only when the deployment
// opts in explicitly (QR_LOGIN_ALLOW_ADMINS=true; the older dev-only name is still accepted).
// The administrator console never accepts a QR-issued session for its password step (see admin.controller).
export function adminQrEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.QR_LOGIN_ALLOW_ADMINS === 'true' || env.QR_LOGIN_ALLOW_DEV_ADMINS === 'true';
}
// Only pass claims obtained from a verified GoTrue JWT. Do not accept request metadata as proof.
export function hasPasswordAmr(amr: unknown) {
  return Array.isArray(amr) && amr.some(entry => entry && typeof entry === 'object' && entry.method === 'password');
}
